export default function ErrorBanner({ error, onDismiss }) {
  if (!error) return null;
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex justify-between">
      <div>
        <div className="font-medium">
          {error.message || 'Đã xảy ra lỗi.'}
          {error.code && (
            <span className="ml-2 font-mono text-xs opacity-70">
              [{error.code}]
            </span>
          )}
        </div>
        {error.details && (
          <div className="mt-1 text-xs font-mono opacity-75 break-all">
            {typeof error.details === 'string'
              ? error.details
              : JSON.stringify(error.details)}
          </div>
        )}
      </div>
      {onDismiss && (
        <button
          onClick={onDismiss}
          className="text-red-400 hover:text-red-600 font-bold"
        >
          ×
        </button>
      )}
    </div>
  );
}