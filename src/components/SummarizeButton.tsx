import { Button } from '@/components/term/Button';

type Props = {
  onClick: () => void;
  loading: boolean;
};

export default function SummarizeButton({ onClick, loading }: Props) {
  return (
    <Button variant="primary" onClick={onClick} disabled={loading}>
      {loading && <span className="t-spinner" aria-hidden="true" />}
      {/* aria-live (not role="status") — a role would exclude this text from
          the button's own accessible-name computation, silently naming it "". */}
      <span aria-live="polite">{loading ? 'Summarizing...' : 'Summarize'}</span>
    </Button>
  );
}
