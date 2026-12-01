import { isNotFound, useTodayMini } from './api';
import { MiniGame, MiniHeader, MiniMessage } from './MiniGame';

/** Today's mini: the NYT Mini from 30 days ago */
const MiniPage = () => {
  const today = useTodayMini();

  return (
    <>
      <MiniHeader title="today's mini" />
      {today.isPending ? (
        <MiniMessage>loading…</MiniMessage>
      ) : isNotFound(today.error) ? (
        <MiniMessage>
          today&apos;s mini isn&apos;t ready yet. check back soon, or play an
          old one.
        </MiniMessage>
      ) : today.isError ? (
        <MiniMessage error>{today.error.message}</MiniMessage>
      ) : (
        <MiniGame puzzle={today.data} />
      )}
    </>
  );
};

export default MiniPage;
