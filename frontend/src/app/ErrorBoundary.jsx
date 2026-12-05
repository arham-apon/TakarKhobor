import { Component } from 'react';
import { withTranslation } from 'react-i18next';

class ErrorBoundaryBase extends Component {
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
    const { t } = this.props;
    if (this.state.error) {
      return (
        <div className="mx-auto max-w-md px-4 py-16 text-center">
          <h1 className="h3">{t('ui.errorTitle')}</h1>
          <p className="sm mt-2 text-muted">{t('ui.errorBody')}</p>
          {/* Plain anchor: the fallback must work even without router context. */}
          <a href="/" className="btn btn-primary mt-4">{t('common.goHome')}</a>
          {this.state.error ? (
            <details className="xs mt-4 text-left text-muted">
              <summary>{t('ui.errorDetail')}</summary>
              <pre className="mt-2 whitespace-pre-wrap">{String(this.state.error.message || this.state.error)}</pre>
            </details>
          ) : null}
        </div>
      );
    }
    return this.props.children;
  }
}

// HOC instead of useTranslation(): error boundaries must stay class components.
export const ErrorBoundary = withTranslation()(ErrorBoundaryBase);