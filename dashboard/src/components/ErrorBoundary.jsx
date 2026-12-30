import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Threads Planner UI error:', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas p-6 text-fg">
        <div className="card w-full max-w-md space-y-4 p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger/15 text-danger">
            <AlertCircle size={22} />
          </div>
          <h1 className="text-lg font-bold">Terjadi kesalahan tampilan</h1>
          <p className="break-words rounded-xl bg-canvas p-3 font-mono text-xs text-muted">
            {this.state.error?.message || String(this.state.error)}
          </p>
          <div className="flex justify-center gap-2">
            <a
              href="#/"
              onClick={() => this.setState({ error: null })}
              className="btn-secondary"
            >
              Ke Overview
            </a>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-primary"
            >
              <RotateCcw size={15} /> Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
