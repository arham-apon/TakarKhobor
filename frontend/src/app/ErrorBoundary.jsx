import { Component } from 'react';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error) {
    console.error('Mockup render error:', error);
  }
  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto max-w-md px-4 py-16 text-center">
          <h1 className="h3">কিছু একটা ভুল হয়েছে</h1>
          <p className="sm mt-2 text-muted">ডেমো রিসেট করে আবার চেষ্টা করুন।</p>
          {/* Plain anchor: the fallback must work even without router context. */}
          <a href="/" className="btn btn-primary mt-4">হোমে ফিরুন</a>
          {this.state.error ? (
            <details className="xs mt-4 text-left text-muted">
              <summary>technical detail</summary>
              <pre className="mt-2 whitespace-pre-wrap">{String(this.state.error.message || this.state.error)}</pre>
            </details>
          ) : null}
        </div>
      );
    }
    return this.props.children;
  }
}
