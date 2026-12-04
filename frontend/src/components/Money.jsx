import { formatVND } from '../utils/format';

export default function Money({ amount, className = '' }) {
  return <span className={className}>{formatVND(amount)}</span>;
}