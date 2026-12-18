import React from "react";

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(err: Error): State {
    return { hasError: true, message: err?.message || "Unexpected rendering error" };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#EFEFEA] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-[24px] border border-[#D4D4CC] bg-[#F8F8F5] p-6 space-y-3">
            <div className="font-mono-num text-[10px] uppercase tracking-[0.14em] text-[#D71921]">
              dotroute recovery mode
            </div>
            <h1 className="text-[20px] font-semibold text-[#141413]">Something went wrong</h1>
            <p className="text-[13px] text-[#5C5C57]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-full bg-[#E7F72E] px-5 py-2 text-[13px] font-semibold text-[#141413] cursor-pointer"
            >
              Reload platform
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
