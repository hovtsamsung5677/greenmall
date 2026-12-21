import toiletIcon from '@assets/icons/туалеты.svg';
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

  const normalizedDirection = normalizeDirection(direction);

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {type === 'STAIRS' ? (
        <>
          <path d="M4 21h5v-5h5v-5h5V6h3" />
          <DirectionArrow direction={normalizedDirection} />
        </>
      ) : type === 'ESCALATOR' ? (
        <>
          <path d="M3 20h4l10-13h4" />
          <path d="M8 20l9-12" />
          <DirectionArrow direction={normalizedDirection} />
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
