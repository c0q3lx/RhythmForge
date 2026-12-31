import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '予期しないエラーが発生しました。',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('RhythmForge Pro runtime error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0D12] text-[#F1F5F9] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#131720] border border-[#2A3346] rounded-xl p-6 space-y-4">
            <h1 className="text-lg font-semibold text-white">画面の表示中にエラーが発生しました</h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              ブラウザの再読み込みをお試しください。改善しない場合は、以下のメッセージを確認してください。
            </p>
            <div className="p-3 rounded-lg bg-[#0E1118] border border-[#232A38] font-mono text-xs text-rose-300 break-words">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-[#0B0D12] hover:bg-amber-400 transition-colors"
            >
              再読み込み
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
