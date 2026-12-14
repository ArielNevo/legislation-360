#!/usr/bin/env python3
"""Build the Arrangements-Law archive dataset from Knesset open data.

Source: the Knesset OData API (https://knesset.gov.il/OdataV4/ParliamentInfo), as mirrored in JSONL by
ZeAlenu/knesset-data (https://github.com/ZeAlenu/knesset-data, CC BY-SA 4.0). Run against a local clone:

    GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 https://github.com/ZeAlenu/knesset-data /path/to/knesset-data
    python3 scripts/arrangements/build_knesset.py /path/to/knesset-data

Writes src/archive/knesset.json (what the app loads) and qa/evidence/archive-quality.json (coverage report).
Nothing is inferred by a language model: every field is copied or derived by a stated rule (see RULES below).
No personal data is kept (initiators and speakers are not exported).
"""
import collections, glob, hashlib, json, os, re, sys

SRC = sys.argv[1] if len(sys.argv) > 1 else '/home/user/zealenu/knesset-data'
D = os.path.join(SRC, 'data')
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'src', 'archive', 'knesset.json')
QA = os.path.join(ROOT, 'qa', 'evidence', 'archive-quality.json')

# The family of names the Arrangements Law has carried since 1985 (see the owner's research brief).
FAMILY = re.compile(r'ההסדרים במשק|הסדרים במשק|הסדרים לשעת חירום|המדיניות הכלכלית|התכנית הכלכלית|התוכנית הכלכלית|ההתייעלות הכלכלית|'
                    r'סדרי עדיפויות לאומיים|יעדי התקציב|להשגת יעדי|תכנית החירום הכלכלית|להבראת כלכלת ישראל|הצמיחה והתעסוקה')
RULES = {
    "family": "הצעה או חוק ששמם תואם אחד משמות משפחת חוק ההסדרים, וכל הצעה שנגזרה מהם דרך פיצול (KNS_BillSplit) או מיזוג (KNS_BillUnion) שנרשמו בכנסת.",
    "cycle": "שנות התקציב שכתובות בשם ההצעה. הצעה מפוצלת או פרק בלי שנים יורשים אותן מההצעה שממנה יצאו.",
    "chapter": "תווית הפרק (\"פרק ז' - משק החשמל\") נלקחת משם ההצעה.",
    "amends": "שורות KNS_LawBinding שבהן ההצעה היא החוק המתקן (סוג קישור \"מתקן\", \"מבטל\" או \"משפיע\").",
    "enacted_as": "שורת KNS_LawBinding מסוג \"החוק המקורי\" שמקשרת את ההצעה לחוק שהתקבל ממנה.",
    "classes": "סיווגי הכנסת (KNS_IsraelLawClassificiation) של החוקים שההצעה מתקנת.",
    "dates": "מועדי ישיבות ועדה ומליאה שבהן ההצעה עמדה על סדר היום (KNS_CmtSessionItem, KNS_PlmSessionItem)."
}

def rows(t):
    for f in sorted(glob.glob(os.path.join(D, t, '*.jsonl'))):
        with open(f, encoding='utf-8') as fh:
            for line in fh:
                if line.strip():
                    yield json.loads(line)

day = lambda s: (s or '')[:10] or None
status = {r['Id']: r['Desc'] for r in rows('KNS_Status')}
committees = {r['Id']: r['Name'].strip() for r in rows('KNS_Committee')}
ministries = {r['Id']: r['Name'].strip() for r in rows('KNS_GovMinistry')}
B = {r['Id']: r for r in rows('KNS_Bill')}
L = {r['Id']: r for r in rows('KNS_IsraelLaw')}
splits = list(rows('KNS_BillSplit')); unions = list(rows('KNS_BillUnion'))

core = {i for i, b in B.items() if FAMILY.search(b['Name'] or '')}
fam = set(core); parent = {}; union_of = collections.defaultdict(list)
for _ in range(6):
    before = len(fam)
    for s in splits:
        if s['MainBillID'] in fam and s['SplitBillID'] not in fam: fam.add(s['SplitBillID']); parent[s['SplitBillID']] = s['MainBillID']
        elif s['MainBillID'] in fam: parent.setdefault(s['SplitBillID'], s['MainBillID'])
    for u in unions:
        if u['MainBillID'] in fam or u['UnionBillID'] in fam:
            fam.update([u['MainBillID'], u['UnionBillID']]); union_of[u['MainBillID']].append(u['UnionBillID'])
    if len(fam) == before: break
fam = {i for i in fam if i in B}

YEARS = re.compile(r'(?:19|20)\d\d')
def years_in(name):
    m = re.search(r'(?:לשנ(?:ת|ות|ים)[^,()]*?)((?:19|20)\d\d(?:\s*(?:ו-?|–|-)\s*(?:19|20)\d\d)?)', name)
    if not m: return None
    ys = sorted(set(int(y) for y in YEARS.findall(m.group(1))))
    return ys
def cycle_of(bid, depth=0):
    b = B[bid]; ys = years_in(b['Name'] or '')
    if ys: return ys
    if bid in parent and depth < 5: return cycle_of(parent[bid], depth + 1)
    return None
LABEL = re.compile(r'^\s*((?:פרק|פרקים|סעיף|סעיפים)\s+[^()\-–:,]+?)\s*(?:\(([^)]+)\)|[-–:]\s*([^,]+))?\s*[,]?\s*$')
def chapter_of(name):
    """Chapter or section label of a split bill: 'פרק ז' - משק החשמל, מתוך ...' or 'סעיפים 5-4 (קרנות השקעה) מתוך ...'."""
    head = re.split(r'\s(?:מתוך|להצעת)\s', name or '', maxsplit=1)[0]
    m = LABEL.match(head)
    if not m: return None, None
    title = (m.group(2) or m.group(3) or '').strip(' -–,')
    return m.group(1).replace('׳', "'").strip(), title or None

# amendments, enactments, classifications, ministries
lb = [r for r in rows('KNS_LawBinding') if r['LawTypeID'] == 2 and r['LawID'] in fam]
cls = collections.defaultdict(set)
for r in rows('KNS_IsraelLawClassificiation'): cls[r['IsraelLawID']].add(r['ClassificiationDesc'].strip())
lmin = collections.defaultdict(set)
for r in rows('KNS_IsraelLawMinistry'):
    n = ministries.get(r.get('GovMinistryID')) or (r.get('MinistryCategoryDesc') or '').strip() or None
    if n and n != 'אין נתונים': lmin[r['IsraelLawID']].add(n)
amends = collections.defaultdict(list); enacted_as = {}
for r in lb:
    if r['BindingTypeDesc'] == 'החוק המקורי': enacted_as[r['LawID']] = r['IsraelLawID']
    elif r['IsraelLawID'] in L:
        amends[r['LawID']].append([r['IsraelLawID'], {'מתקן': 'a', 'מבטל': 'r', 'משפיע': 'e'}.get(r['BindingTypeDesc'], 'a'), 1 if r['AmendmentTypeDesc'] == 'ישיר' else 0])

# documents
GROUPS = collections.Counter()
docs = collections.defaultdict(list)
for d in rows('KNS_DocumentBill'):
    if d['BillID'] in fam and d.get('FilePath'):
        g = (d['GroupTypeDesc'] or '').replace('\r', '').replace('פונצ  בננה', 'פונצ בננה').strip()
        GROUPS[g] += 1
        docs[d['BillID']].append([g, d['FilePath'].replace('\\', '/').replace('gov.il//', 'gov.il/'), (d['ApplicationDesc'] or '').upper()])

# session dates
csess = {r['Id']: (day(r['StartDate']), r['CommitteeID']) for r in rows('KNS_CommitteeSession')}
psess = {r['Id']: day(r['StartDate']) for r in rows('KNS_PlenumSession')}
cdates = collections.defaultdict(set); pdates = collections.defaultdict(set)
disc = {}
for r in rows('KNS_CmtSessionItem'):
    s = csess.get(r['CommitteeSessionID'])
    if not s or not s[0]: continue
    if r['ItemID'] in fam: cdates[r['ItemID']].add(s[0])
    elif FAMILY.search(r['Name'] or ''):
        k = (re.sub(r'\s+', ' ', r['Name']).strip(), s[1])
        e = disc.setdefault(k, {'name': k[0], 'committee': committees.get(s[1]), 'dates': set()}); e['dates'].add(s[0])
for r in rows('KNS_PlmSessionItem'):
    if r.get('ItemID') in fam and psess.get(r['PlenumSessionID']): pdates[r['ItemID']].add(psess[r['PlenumSessionID']])

# laws of the family (by name) + laws the family bills became
law_ids = {i for i, l in L.items() if FAMILY.search(l['Name'] or '')}
# Companion laws named in the owner's research brief (enacted with the budget, under their own names).
COMPANIONS = {2001371, 2216637, 2230587, 2230588, 2242327}
law_ids |= {i for i in COMPANIONS if i in L}
core_law_ids = set(law_ids)
law_bill = {}
for bid, lid in enacted_as.items():
    if lid in L: law_bill.setdefault(lid, bid)

def law_rec(lid):
    l = L[lid]; bid = law_bill.get(lid)
    return {'id': lid, 'name': l['Name'].strip(), 'pub': day(l['PublicationDate']), 'latest': day(l['LatestPublicationDate']),
            'valid': (l['LawValidityDesc'] or '').strip() or None, 'knesset': l['KnessetNum'], 'bill': bid,
            'cycle': years_in(l['Name']) , 'classes': sorted(cls.get(lid, ())), 'ministries': sorted(lmin.get(lid, ())),
            'core': lid in core_law_ids, 'companion': lid in COMPANIONS}

bills = []
for bid in sorted(fam):
    b = B[bid]; ch, ch_title = chapter_of(b['Name'])
    gaz = None
    if b['PublicationSeriesDesc'] and b['MagazineNumber']:
        gaz = f"{b['PublicationSeriesDesc'].strip()} {b['MagazineNumber']}" + (f", עמ' {b['PageNumber']}" if b['PageNumber'] else '')
    bills.append({
        'id': bid, 'name': re.sub(r'\s+', ' ', b['Name']).strip(), 'knesset': b['KnessetNum'], 'type': (b['SubTypeDesc'] or '').strip() or None,
        'status': status.get(b['StatusID']), 'num': b['Number'], 'pub': day(b['PublicationDate']), 'gazette': gaz,
        'first': (b['PublicationSeriesFirstCallDesc'] or '').strip() or None, 'committee': committees.get(b['CommitteeID']),
        'cycle': cycle_of(bid), 'chapter': ch, 'chapterTitle': ch_title, 'parent': parent.get(bid), 'unions': union_of.get(bid, []),
        'law': enacted_as.get(bid), 'amends': amends.get(bid, []), 'docs': docs.get(bid, []),
        'cmt': sorted(cdates.get(bid, ())), 'plenum': sorted(pdates.get(bid, ())), 'core': bid in core,
        'summary': (b.get('SummaryLaw') or '').strip() or None,
    })

# every Israeli law touched: the family laws, the laws they became, and the laws they amended (name + classes only)
touched = set(law_ids) | {b['law'] for b in bills if b['law']} | {a[0] for b in bills for a in b['amends']}
laws = [law_rec(i) for i in sorted(touched) if i in L]
discussions = sorted(({'name': e['name'], 'committee': e['committee'], 'dates': sorted(e['dates'])} for e in disc.values()), key=lambda e: e['dates'][0])

snapshot = max((r.get('LastUpdatedDate') or '') for r in B.values())[:10]
manifest_sha = hashlib.sha256(open(os.path.join(SRC, 'manifest.yaml'), 'rb').read()).hexdigest()[:16]
out = {'meta': {'source': 'Knesset OData API, via ZeAlenu/knesset-data', 'source_url': 'https://knesset.gov.il/OdataV4/ParliamentInfo',
                'mirror_url': 'https://github.com/ZeAlenu/knesset-data', 'license': 'CC BY-SA 4.0', 'snapshot': snapshot, 'manifest_sha256_16': manifest_sha,
                'rules': RULES},
       'laws': laws, 'bills': bills, 'discussions': discussions}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f: json.dump(out, f, ensure_ascii=False, separators=(',', ':'))

def cov(items, key): return round(100 * sum(1 for x in items if x.get(key)) / max(1, len(items)), 1)
by_k = collections.Counter(b['knesset'] for b in bills)
quality = {'snapshot': snapshot, 'counts': {'core_bills': len(core), 'family_bills': len(bills), 'gov_bills': sum(1 for b in bills if b['type'] == 'ממשלתית'),
            'laws_family': len(core_law_ids), 'laws_touched': len(laws), 'amendment_links': sum(len(b['amends']) for b in bills),
            'documents': sum(len(b['docs']) for b in bills), 'committee_dates': sum(len(b['cmt']) for b in bills), 'plenum_dates': sum(len(b['plenum']) for b in bills),
            'other_committee_items': len(discussions), 'splits': sum(1 for b in bills if b['parent']), 'unions': sum(len(b['unions']) for b in bills)},
           'coverage_pct': {'bill_cycle': cov(bills, 'cycle'), 'bill_committee': cov(bills, 'committee'), 'bill_docs': cov(bills, 'docs'),
                            'bill_status': cov(bills, 'status'), 'law_classes': cov(laws, 'classes'), 'law_ministries': cov(laws, 'ministries')},
           'doc_groups': dict(GROUPS.most_common()), 'bills_by_knesset': dict(sorted(by_k.items())),
           'family_laws_by_year': sorted([(l['pub'] or '')[:4] for l in laws if l['core']])}
with open(QA, 'w', encoding='utf-8') as f: json.dump(quality, f, ensure_ascii=False, indent=1)
print(json.dumps(quality['counts'], ensure_ascii=False), os.path.getsize(OUT) // 1024, 'KB')
