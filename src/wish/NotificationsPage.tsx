import { Link } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBell,
  faChevronRight,
} from '@fortawesome/free-solid-svg-icons';
import { useNotificationSettings, usePauseNotifications } from './api';
import { useInstall } from './install';
import {
  Switch,
  TurnOnNotifications,
  hearing,
  notifyLink,
  notifySummary,
  useDevicePush,
} from './Notify';
import {
  ListFace,
  ListTitle,
  Loading,
  Message,
  SectionHead,
  listFaces,
} from './ui';
import { KINDS } from './words';
import type { Notifications } from './types';
import type { FC } from 'react';
import { cn } from '@/utils';

type NotifyList = Notifications['lists'][number];

/**
 * A list you hear about, as one card: its name and what you hear. Tap it to change that
 * on the list itself (a giver's bell, or a runner's settings).
 */
const ListCard: FC<{ list: NotifyList }> = ({ list }) => {
  const kind = KINDS.find((k) => k.kind === list.kind)!;
  return (
    <li className="min-w-0">
      <Link
        {...notifyLink(list)}
        className="wish-press [--press:0.985] flex items-center gap-3.5 p-4 rounded-3xl bg-(--w-card) hover:bg-(--w-banner)"
      >
        {listFaces(list).length > 0 ? (
          <ListFace users={listFaces(list)} />
        ) : (
          <span className="grid place-items-center shrink-0 size-10 rounded-full bg-(--w-plate) text-sm text-(--w-deep)">
            <FontAwesomeIcon icon={kind.icon} />
          </span>
        )}
        <span className="flex flex-col gap-0.5 flex-1 min-w-0">
          <span className="text-xl leading-tight truncate text-(--w-deep)">
            <ListTitle list={list} />
          </span>
          <span className="flex items-center gap-1.5 text-sm leading-snug text-(--w-soft)">
            <FontAwesomeIcon icon={faBell} className="text-xs" />
            {notifySummary(list.notify, list.role)}
          </span>
        </span>
        <FontAwesomeIcon
          icon={faChevronRight}
          className="shrink-0 text-sm text-(--w-soft)"
        />
      </Link>
    </li>
  );
};

/** A switch that pauses all of Wishlist's notifications, keeping what each list is set to */
export const MainSwitch: FC<{ paused: boolean }> = ({ paused }) => {
  const pause = usePauseNotifications();
  const on = !(pause.isPending ? pause.variables : paused);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-4 p-4 rounded-3xl bg-(--w-card)">
        <span className="flex-1 text-xl leading-tight text-(--w-deep)">
          notifications
        </span>
        <Switch
          on={on}
          label="notifications"
          onToggle={() => pause.mutate(on)}
        />
      </div>
      {pause.isError && <Message error>{pause.error.message}</Message>}
    </div>
  );
};

/**
 * On an Android phone, until Wishlist is on its home screen: one quiet line saying so. A
 * tap installs it where the browser can; elsewhere it says where to look.
 */
export const AndroidInstallTip = () => {
  const install = useInstall();
  if (install.platform !== 'android' || install.installed) return null;
  return install.prompt ? (
    <button
      type="button"
      onClick={() => void install.prompt?.()}
      className="-mt-6 self-start text-left text-sm text-(--w-soft) underline underline-offset-4 decoration-(--w-line) cursor-pointer"
    >
      add wishlist to your home screen
    </button>
  ) : (
    <p className="-mt-6 text-sm text-(--w-soft)">
      tip: add wishlist to your home screen from your browser’s ⋮ menu
    </p>
  );
};

/**
 * Everything you hear from Wishlist in one place: a switch that pauses it all, and the
 * lists you hear about (not ones that have ended). Each list's choices are changed on the list itself. Until this
 * device has notifications it's only a button to turn them on. Only Wishlist's: the
 * Daily Doodle's are its own.
 */
const NotificationsPage = () => {
  const settings = useNotificationSettings();
  const device = useDevicePush();
  if (settings.isPending || device.state === 'checking') return <Loading />;
  if (settings.isError)
    return <Message error>{settings.error.message}</Message>;
  const { paused } = settings.data;
  // A list whose day has passed sends nothing more, so it isn't one you hear about
  const lists = settings.data.lists.filter(
    (l) => !l.ended && hearing(l.notify),
  );
  return (
    <div className="wish-page flex flex-col gap-8 w-full pb-10">
      <h1 className="text-[2.4rem] leading-[1.05] text-(--w-deep)">
        notifications
      </h1>
      <AndroidInstallTip />

      {device.state !== 'on' ? (
        <TurnOnNotifications page />
      ) : (
        <>
          <MainSwitch paused={paused} />

          <section className="flex flex-col gap-3">
            <SectionHead>lists you hear about</SectionHead>
            {lists.length === 0 ? (
              <Message>
                none yet. ring the bell on a friend's list, or pick what you
                hear in your own list's settings.
              </Message>
            ) : (
              <ul
                className={cn(
                  'grid grid-cols-1 gap-2.5',
                  paused && 'opacity-60',
                )}
              >
                {lists.map((list) => (
                  <ListCard key={list.id} list={list} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
};

export default NotificationsPage;
