const Icon = ({ d }) => (
  <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)

export const CloseIcon = () => <Icon d="M5 5l10 10M15 5L5 15" />
export const PlusIcon = () => <Icon d="M10 4v12M4 10h12" />
export const PreviousIcon = () => <Icon d="M12 5l-5 5 5 5" />
export const NextIcon = () => <Icon d="M8 5l5 5-5 5" />
