import toiletIcon from '@assets/icons/туалеты.svg';
import toiletMenIcon from '@assets/icons/туалет-мужской.svg';
import toiletWomenIcon from '@assets/icons/туалет-женский.svg';
import toiletFamilyIcon from '@assets/icons/туалет-мать-ребенок.svg';
import toiletAccessibleIcon from '@assets/icons/туалет-мгн.svg';
import type { InfrastructureIconType } from '@api/infrastructureIcons';
import type { ApiRouteDirection } from '@api/types';
import { normalizeDirection } from '@utils/direction';

function DirectionArrow({ direction }: { direction: ApiRouteDirection }) {
  if (direction === 'UP') {
    return <path d="M4.5 11V3.5M2.2 5.7 4.5 3.5l2.3 2.2" />;
  }
  if (direction === 'DOWN') {
    return <path d="M4.5 3.5V11M2.2 8.8 4.5 11l2.3-2.2" />;
  }
  return (
    <path d="M4.5 3.5v7M2.2 5.7 4.5 3.5l2.3 2.2M2.2 8.8 4.5 11l2.3-2.2" />
  );
}

export default function InfrastructureGlyph({
  type,
  direction,
}: {
  type: InfrastructureIconType;
  direction?: ApiRouteDirection | null;
}) {
  if (type === 'TOILET') return <img src={toiletIcon} alt="" draggable={false} />;
  if (type === 'TOILET_MEN') return <img src={toiletMenIcon} alt="" draggable={false} />;
  if (type === 'TOILET_WOMEN') return <img src={toiletWomenIcon} alt="" draggable={false} />;
  if (type === 'TOILET_FAMILY') return <img src={toiletFamilyIcon} alt="" draggable={false} />;
  if (type === 'TOILET_ACCESSIBLE') return <img src={toiletAccessibleIcon} alt="" draggable={false} />;

  const normalizedDirection = normalizeDirection(direction);

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {type === 'STAIRS' ? (
        <>
          <path d="M4 21h4.5v-4.5H13V12h4.5V7.5H21" />
          <DirectionArrow direction={normalizedDirection} />
        </>
      ) : type === 'ESCALATOR' ? (
        <>
          <path d="M3 20h4l10-13h4" />
          <path d="M8 20l9-12" />
          <DirectionArrow direction={normalizedDirection} />
        </>
      ) : type === 'ADMINISTRATOR' ? (
        <>
          <circle cx="9" cy="7" r="4" />
          <path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2" />
          <path d="m16 11 2 2 4-4" />
        </>
      ) : type === 'SECURITY' ? (
        <>
          <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
          <circle cx="12" cy="10.5" r="3.2" />
          <path d="M6.8 18.4a5.5 5.5 0 0 1 10.4 0" />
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
