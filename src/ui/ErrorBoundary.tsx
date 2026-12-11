import { Component, type ReactNode } from 'react';

/**
 * SEC (F4): one malformed row must not take the whole app down for every user.
 * Shows a generic message (no stack or data in the UI) and recovers when the route changes.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error('render failed', error); }
  componentDidMount() { window.addEventListener('hashchange', this.reset); }
  componentWillUnmount() { window.removeEventListener('hashchange', this.reset); }
  reset = () => { if (this.state.failed) this.setState({ failed: false }); };
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="gate"><div className="gate-card" role="alert">
        <h1>משהו השתבש בתצוגה</h1>
        <p>הנתונים לא נפגעו. חזרו לדף הבית או רעננו את הדף.</p>
        <p><a href="#/">לדף הבית</a></p>
      </div></main>
    );
  }
}
