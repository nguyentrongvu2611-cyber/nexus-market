export default function Spinner({ label = 'Đang tải…' }) {
  return (
    <div className="flex items-center justify-center py-12 gap-3 text-gray-500">
      <div className="h-6 w-6 border-2 border-gray-300 border-t-brand-600 rounded-full animate-spin" />
      <span className="text-sm">{label}</span>
    </div>
  );
}