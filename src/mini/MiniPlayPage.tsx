import { useParams } from '@tanstack/react-router';
import { formatDay, isNotFound, useMini } from './api';
import { MiniGame, MiniHeader, MiniMessage } from './MiniGame';

/** One mini from the archive */
const MiniPlayPage = () => {
  const { nytDate } = useParams({ from: '/mini/$nytDate' });
  const mini = useMini(nytDate);

  return (
    <>
      <MiniHeader title="from the archive" />
      {mini.isPending ? (
        <MiniMessage>loading…</MiniMessage>
      ) : isNotFound(mini.error) ? (
        <MiniMessage>
          there&apos;s no mini for {formatDay(nytDate)}.
        </MiniMessage>
      ) : mini.isError ? (
        <MiniMessage error>{mini.error.message}</MiniMessage>
      ) : (
        <MiniGame key={nytDate} puzzle={mini.data} />
      )}
    </>
  );
};

export default MiniPlayPage;
