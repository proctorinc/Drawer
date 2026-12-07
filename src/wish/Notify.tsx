import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBell,
  faBellSlash,
  faCartShopping,
  faCommentDots,
  faListUl,
  faLock,
} from '@fortawesome/free-solid-svg-icons';
import { useSetNotify } from './api';
import { useSheetParam } from './sheetParam';
import { Button, ChoiceCard, Drawer, IconButton, Message } from './ui';
import type { ListNotify, Notify, Role, WishList } from './types';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import type { FC, ReactNode } from 'react';
import { useNotifications } from '@/notifications/NotificationContext';
import { cn } from '@/utils';

// Wishlist's notifications are its own: this device subscribes to them from Wishlist's
// address, and the Daily Doodle's stay however they were. Until this device has them,
// nothing here says they're on: the notifications page is only a button to turn them on,
// and a list's choices all show off. Switching one on asks the browser first, and only
// saves once it's said yes. After that each list says what you hear of it, and the
// notifications page pauses the lot.

/** Whether this device gets Wishlist's notifications */
export type DeviceState = 'checking' | 'unsupported' | 'blocked' | 'off' | 'on';

export const useDevicePush = () => {
  const {
    isSupported,
    permission,
    subscription,
    hasChecked,
    subscribeToPush,
    error,
  } = useNotifications();
  const state: DeviceState = !isSupported
    ? 'unsupported'
    : !hasChecked
      ? 'checking'
      : permission === 'denied'
        ? 'blocked'
        : subscription
          ? 'on'
          : 'off';
  return { state, turnOn: subscribeToPush, error };
};

/**
 * What this device needs to get notifications, if anything: a button to turn them on, or
 * why it can't. Nothing once they're on, unless `always`.
 */
export const DeviceNote: FC<{ always?: boolean }> = ({ always }) => {
  const { state, turnOn, error } = useDevicePush();
  const [asking, setAsking] = useState(false);
  if (state === 'checking') return null;
  if (state === 'on')
    return always ? (
      <Note icon={faBell}>notifications are on for this device.</Note>
    ) : null;
  if (state === 'unsupported')
    return (
      <Note icon={faBellSlash}>
        this browser can't get notifications. on an iphone, add wishlist to your
        home screen first, then open it from there.
      </Note>
    );
  if (state === 'blocked')
    return (
      <Note icon={faBellSlash}>
        notifications are blocked for wishlist. allow them in your browser's
        site settings, then come back.
      </Note>
    );
  return (
    <div className="flex flex-col gap-3 p-4 rounded-3xl bg-(--w-banner)">
      <p className="leading-snug">
        turn on notifications on this device to hear about your lists. it's just
        wishlist: the daily doodle's stay as they are.
      </p>
      <Button
        size="sm"
        icon={faBell}
        className="self-start"
        disabled={asking}
        busy={asking}
        onClick={() => {
          setAsking(true);
          void turnOn().finally(() => setAsking(false));
        }}
      >
        turn on notifications
      </Button>
      {error && <Message error>{error.toLowerCase()}</Message>}
    </div>
  );
};

const Note: FC<{ icon: IconDefinition; children: ReactNode }> = ({
  icon,
  children,
}) => (
  <p className="flex items-start gap-2.5 leading-snug text-(--w-soft)">
    <FontAwesomeIcon icon={icon} className="mt-1 text-sm" />
    <span>{children}</span>
  </p>
);

/** A list's notification choices, in the order they're shown */
const KEYS = ['bought', 'added', 'questions'] as const;

/** What each choice means, to a giver or to someone running the list */
const choiceWords = (
  key: (typeof KEYS)[number],
  role: Role,
  youSee?: WishList['youSee'],
): { icon: IconDefinition; title: string; description: string } => {
  const admin = role === 'admin';
  switch (key) {
    case 'bought':
      return {
        icon: faCartShopping,
        title: 'something’s bought',
        description: !admin
          ? 'when someone gets something, so nobody doubles up'
          : youSee === 'taken'
            ? 'when something’s taken. not who’s getting it: that stays a surprise'
            : youSee === 'everything'
              ? 'when someone gets something, and who'
              : 'when something’s bought, as much as the surprise lets you see',
      };
    case 'added':
      return {
        icon: faListUl,
        title: 'new things',
        description: admin
          ? 'when someone else running it adds something'
          : 'when something new goes on the list',
      };
    case 'questions':
      return {
        icon: faCommentDots,
        title: admin ? 'questions' : 'answers',
        description: admin
          ? 'when a giver asks about something'
          : 'when a question about something is answered. you always hear back on your own.',
      };
  }
};

/**
 * Why someone running a list can't have a choice. Only runners are ever kept from one:
 * a surprise keeps what's bought from them (the server sends none of it), and with no
 * one else running the list, nobody else adds things.
 */
const unavailableWhy: Partial<Record<(typeof KEYS)[number], string>> = {
  bought:
    'off: this list is a surprise to you, so you won’t hear when anything’s bought. nothing gets given away.',
  added: 'off: only you run this list, so nobody else adds things to it.',
};

/** A choice that can't be switched on, greyed, with why */
const UnavailableChoice: FC<{
  icon: IconDefinition;
  title: string;
  why: string;
}> = ({ icon, title, why }) => (
  <div
    role="checkbox"
    aria-checked={false}
    aria-disabled={true}
    className="flex items-start gap-3.5 w-full p-4 rounded-3xl border-[1.5px] border-dashed border-(--w-line) text-(--w-soft)"
  >
    <span className="grid place-items-center shrink-0 size-10 rounded-full bg-(--w-plate) text-sm opacity-60">
      <FontAwesomeIcon icon={icon} />
    </span>
    <span className="flex flex-col gap-1 flex-1 min-w-0 pt-0.5">
      <span className="text-xl leading-tight line-through decoration-1">
        {title}
      </span>
      <span className="leading-snug text-[0.95rem] italic">{why}</span>
    </span>
    <FontAwesomeIcon icon={faLock} className="shrink-0 mt-2.5 text-sm" />
  </div>
);

/** Something's switched on that you may have */
export const hearing = (notify: ListNotify) =>
  KEYS.some((k) => notify.on[k] && notify.can[k]);

/** Where you change what you hear about a list: its bell's drawer, or its settings */
export const notifyLink = (list: { id: string; role: Role }) =>
  list.role === 'admin'
    ? ({
        to: '/wish/$id/settings',
        params: { id: list.id },
        search: { sheet: 'setting-notify' },
      } as const)
    : ({
        to: '/wish/$id',
        params: { id: list.id },
        search: { sheet: 'notify' },
      } as const);

/**
 * A small bell after a list's name while you hear about it, for runners and givers alike.
 * Tap it to change what you hear.
 */
export const TitleBell: FC<{ list: WishList }> = ({ list }) => {
  // A giver's opens the bell's drawer right here; a runner's goes to the list's settings
  const sheet = useSheetParam('notify');
  if (!hearing(list.notify)) return null;
  const label = `notifications on: ${notifySummary(list.notify, list.role)}`;
  const className =
    'wish-press inline-grid place-items-center size-8 ml-2 align-middle -translate-y-1 rounded-full bg-(--w-card) text-sm text-(--w-deep) hover:bg-(--w-banner)';
  return list.role === 'admin' ? (
    <Link
      {...notifyLink(list)}
      aria-label={label}
      title={label}
      className={className}
    >
      <FontAwesomeIcon icon={faBell} />
    </Link>
  ) : (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => sheet.open()}
      className={cn(className, 'cursor-pointer')}
    >
      <FontAwesomeIcon icon={faBell} />
    </button>
  );
};

/** Something's switched on */
export const anyOn = (notify: Notify) => KEYS.some((k) => notify[k]);

/** In a few words, what you hear about a list */
export const notifySummary = (notify: ListNotify, role: Role) => {
  const on = KEYS.filter((k) => notify.on[k] && notify.can[k]);
  if (on.length === 0) return 'off';
  const words = {
    bought: 'what’s bought',
    added: 'new things',
    questions: role === 'admin' ? 'questions' : 'answers',
  };
  return on.map((k) => words[k]).join(', ');
};

/**
 * Changing what you hear about a list, saved as soon as it's picked. The choices have
 * already turned on this device's notifications by then (see `NotifyChoices`).
 */
export const useNotifyChange = (listId: string) => {
  const save = useSetNotify(listId);
  const change = (next: Notify, options?: Parameters<typeof save.mutate>[1]) =>
    save.mutate(next, options);
  return { change, save };
};

/** An on/off switch */
export const Switch: FC<{
  on: boolean;
  label: string;
  onToggle: () => void;
}> = ({ on, label, onToggle }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    onClick={onToggle}
    className={cn(
      'wish-press relative shrink-0 w-14 h-8 rounded-full cursor-pointer transition-colors',
      on ? 'bg-(--w-ink)' : 'bg-(--w-line)',
    )}
  >
    <span
      className={cn(
        'absolute top-1 left-1 size-6 rounded-full bg-(--w-cream) transition-transform',
        on && 'translate-x-6',
      )}
    />
  </button>
);

/** Nothing on */
const NONE: Notify = { bought: false, added: false, questions: false };

/**
 * A list's choices: a switch for all of them at once, then each a card you tap on or off.
 * Switching all of them on turns on every one you may have.
 *
 * They're what this device will hear, so until it has notifications they all show off,
 * whatever's saved. Switching one on then asks the browser first, and changes nothing
 * unless it says yes; where it can't (blocked, or a browser without them) they can't be
 * switched at all, and `DeviceNote` says why.
 */
export const NotifyChoices: FC<{
  notify: ListNotify;
  role: Role;
  /** How much of what's bought you see; not known on the notifications page */
  youSee?: WishList['youSee'];
  onChange: (next: Notify) => void;
  disabled?: boolean;
}> = ({ notify: saved, role, youSee, onChange: save, disabled }) => {
  const device = useDevicePush();
  const [asking, setAsking] = useState(false);
  const live = device.state === 'on' || device.state === 'checking';
  const notify = live ? saved : { ...saved, on: NONE };
  const stuck = device.state === 'blocked' || device.state === 'unsupported';
  const onChange = (next: Notify) => {
    if (live) return save(next);
    if (stuck || asking) return;
    setAsking(true);
    void device
      .turnOn()
      .then((ok) => ok && save(next))
      .finally(() => setAsking(false));
  };
  return (
    <div
      className={cn(
        'flex flex-col gap-2.5',
        (disabled || stuck || asking) && 'opacity-60',
        stuck && 'pointer-events-none',
      )}
      role="group"
      aria-label="what you hear about"
      aria-disabled={stuck || undefined}
    >
      <div className="flex items-center gap-4 px-4 py-3 rounded-3xl bg-(--w-card)">
        <span className="flex-1 text-xl leading-tight text-(--w-deep)">
          {hearing(notify) ? 'notifications on' : 'notifications off'}
        </span>
        <Switch
          on={hearing(notify)}
          label="all notifications for this list"
          onToggle={() => onChange(hearing(notify) ? NONE : { ...notify.can })}
        />
      </div>
      {KEYS.map((key) => {
        const words = choiceWords(key, role, youSee);
        if (!notify.can[key]) {
          const why = unavailableWhy[key];
          return why ? (
            <UnavailableChoice
              key={key}
              icon={words.icon}
              title={words.title}
              why={why}
            />
          ) : null;
        }
        return (
          <ChoiceCard
            key={key}
            multi
            {...words}
            selected={notify.on[key]}
            onSelect={() =>
              onChange(
                // Off on this device: switching one on keeps what's saved for the rest
                { ...(live ? notify.on : saved.on), [key]: !notify.on[key] },
              )
            }
          />
        );
      })}
    </div>
  );
};

/**
 * A giver's bell, in the top bar of a friend's list: ink while it's ringing. Tapping it
 * opens what you hear about the list.
 */
export const BellButton: FC<{ list: WishList }> = ({ list }) => {
  const sheet = useSheetParam('notify');
  const on = anyOn(list.notify.on);
  return (
    <>
      <IconButton
        icon={on ? faBell : faBellSlash}
        label={on ? 'notifications on' : 'notifications'}
        active={on}
        onClick={() => sheet.open()}
      />
      {sheet.shown && (
        <NotifyDrawer list={list} gone={sheet.gone} onClose={sheet.closed} />
      )}
    </>
  );
};

const NotifyDrawer: FC<{
  list: WishList;
  gone: boolean;
  onClose: () => void;
}> = ({ list, gone, onClose }) => {
  const { change, save } = useNotifyChange(list.id);
  const [done, setDone] = useState(false);
  return (
    <Drawer
      title="notifications"
      onClose={onClose}
      done={done || gone}
      footer={
        <>
          <Link
            to="/wish/notifications"
            className="wish-press flex-1 grid place-items-center h-12 rounded-full bg-(--w-card) hover:bg-(--w-banner)"
          >
            all notifications
          </Link>
          <Button className="flex-1" onClick={() => setDone(true)}>
            done
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <DeviceNote />
        <NotifyChoices
          notify={list.notify}
          role={list.role}
          youSee={list.youSee}
          onChange={(next) => change(next)}
          disabled={save.isPending}
        />
        {save.isError && <Message error>{save.error.message}</Message>}
      </div>
    </Drawer>
  );
};
