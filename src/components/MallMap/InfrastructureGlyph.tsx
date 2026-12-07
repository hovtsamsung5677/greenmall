import toiletIcon from '@assets/icons/туалеты.svg';
import escalatorIcon from '@assets/icons/инфраструктура.svg';
import type { InfrastructureIconType } from '@api/infrastructureIcons';

export default function InfrastructureGlyph({ type }: { type: InfrastructureIconType }) {
  if (type === 'TOILET') return <img src={toiletIcon} alt="" draggable={false} />;
  if (type === 'ESCALATOR') return <img src={escalatorIcon} alt="" draggable={false} />;

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {type === 'STAIRS' ? (
        <>
          <path d="M3 20h5v-5h5v-5h5V5h3" />
          <path d="M3 13 13 3M8 3h5v5" />
        </>
      ) : (
        <>
          <rect x="5" y="8" width="14" height="13" rx="1.5" />
          <path d="M12 9v11M3 6V2M1 4l2-2 2 2M21 2v4m-2-2 2 2 2-2" />
        </>
      )}
    </svg>
  );
}
