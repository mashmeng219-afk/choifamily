import { Component, type ErrorInfo, type ReactNode } from 'react';
import { SaekdongStrip } from './SaekdongStrip';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let readable = '예기치 않은 오류가 발생했습니다.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed.error) {
        readable = `권한 또는 데이터 동기화 오류: ${parsed.error}`;
      }
    } catch {
      if (error.message) {
        readable = error.message;
      }
    }
    return { hasError: true, message: readable };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Uncaught error:', error, info);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#192A51] px-4">
          <div className="w-full max-w-md bg-[#EFF5FC] border border-[#8CA3C7] rounded-3xl overflow-hidden shadow-2xl text-center">
            <SaekdongStrip className="h-1.5" />
            <div className="p-6">
              <h2 className="font-display text-lg font-bold text-[#192A51] mb-2">
                문제가 발생했습니다
              </h2>
              <p className="text-sm text-[#4F6383] mb-6 break-words">{this.state.message}</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#192A51] text-white text-sm font-medium hover:bg-[#23396B] transition-colors cursor-pointer"
              >
                새로고침
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
