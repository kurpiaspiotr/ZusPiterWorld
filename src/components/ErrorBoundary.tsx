import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Wystąpił nieoczekiwany błąd.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught:', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-[100dvh] w-screen items-center justify-center bg-[#0c0a0f] p-6 text-[#faf6ef]">
          <div className="zpw-panel max-w-md rounded-3xl p-6 text-center">
            <h2 className="text-lg font-bold text-[#f6e1ad]">Coś poszło nie tak</h2>
            <p className="mt-2 break-words text-xs text-[#faf6ef]/70">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="zpw-btn-primary mt-4 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
            >
              Odśwież grę
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
