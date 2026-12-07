import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowUpFromBracket,
  faBell,
  faBellSlash,
  faCartShopping,
  faCommentDots,
  faListUl,
  faLock,
  faSquarePlus,
} from '@fortawesome/free-solid-svg-icons';
import { useSetNotify } from './api';
import { useInstall } from './install';
import { useSheetParam } from './sheetParam';
import { Button, ChoiceCard, Drawer, IconButton, Message } from './ui';
import type { ListNotify, Notify, Role, WishList } from './types';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import type { FC } from 'react';
import { useNotifications } from '@/notifications/NotificationContext';
import { cn } from '@/utils';

// Wishlist's notifications are its own: this device subscribes to them from Wishlist's
// address, and the Daily Doodle's stay however they were. Until this device has them,
// nothing here says they're on: wherever they're set (the notifications page, a list's
// bell or settings, a new list's last step) there's only a button to turn them on, which
// asks the browser. After that each list says what you hear of it, and the notifications
// page pauses the lot.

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
 * In place of notification choices until this device has notifications: a bell and a
 * button to turn them on (the browser asks once), or why it can't. Nothing else shows,
 * so nothing looks on while this device won't hear any of it. `page` fills the
 * notifications page; elsewhere it sits in the section it covers.
 */
export const TurnOnNotifications: FC<{ page?: boolean }> = ({ page }) => {
  const device = useDevicePush();
  const install = useInstall();
  const [asking, setAsking] = useState(false);
  // An iPhone only gets them from the home screen: until it's there, that's the first step
  if (install.platform === 'ios' && !install.installed)
    return <AddToHomeScreen page={page} />;
  const stuck = device.state === 'blocked' || device.state === 'unsupported';
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-5 px-4 text-center',
        page ? 'flex-1 min-h-[55dvh]' : 'py-8 rounded-3xl bg-(--w-banner)',
      )}
    >
      <span
        className={cn(
          'grid place-items-center rounded-full bg-(--w-card) text-(--w-deep)',
          page ? 'size-20 text-3xl' : 'size-16 text-2xl',
        )}
      >
        <FontAwesomeIcon icon={stuck ? faBellSlash : faBell} />
      </span>
      <p className="max-w-[20rem] text-xl leading-snug text-(--w-deep)">
        {device.state === 'blocked'
          ? 'notifications are blocked for wishlist. allow them in your browser’s site settings, then come back.'
          : device.state === 'unsupported'
            ? install.platform === 'ios'
              ? 'this iphone can’t get notifications. updating it to ios 16.4 or later will let it.'
              : 'this browser can’t get notifications.'
            : 'turn on notifications to hear about your lists on this device.'}
      </p>
      {!stuck && (
        <Button
          icon={faBell}
          disabled={asking}
          busy={asking}
          onClick={() => {
            setAsking(true);
            void device.turnOn().finally(() => setAsking(false));
          }}
        >
          enable notifications
        </Button>
      )}
      {device.error && <Message error>{device.error.toLowerCase()}</Message>}
    </div>
  );
};

/**
 * On an iPhone in a browser tab, in place of the button: how to put Wishlist on the home
 * screen, where it can get notifications. Opened from there, the button shows instead.
 */
const AddToHomeScreen: FC<{ page?: boolean }> = ({ page }) => (
  <div
    className={cn(
      'flex flex-col items-center justify-center gap-5 px-4 text-center',
      page ? 'flex-1 min-h-[55dvh]' : 'py-8 rounded-3xl bg-(--w-banner)',
    )}
  >
    <span
      className={cn(
        'grid place-items-center rounded-full bg-(--w-card) text-(--w-deep)',
        page ? 'size-20 text-3xl' : 'size-16 text-2xl',
      )}
    >
      <FontAwesomeIcon icon={faBell} />
    </span>
    <p className="max-w-[20rem] text-xl leading-snug text-(--w-deep)">
      to get notifications on an iphone, add wishlist to your home screen first.
    </p>
    <ol className="flex flex-col gap-2.5 w-full max-w-[20rem] text-left">
      {[
        <>
          tap share{' '}
          <FontAwesomeIcon icon={faArrowUpFromBracket} className="text-sm" />
          <span className="block text-sm text-(--w-soft)">
            in safari it may be under the ••• button
          </span>
        </>,
        <>
          tap add to home screen{' '}
          <FontAwesomeIcon icon={faSquarePlus} className="text-sm" />
        </>,
        <>open wishlist from your home screen and turn them on there</>,
      ].map((step, i) => (
        <li
          key={i}
          className="flex items-start gap-3 p-3.5 rounded-2xl bg-(--w-card) text-(--w-deep) leading-snug"
        >
          <span className="grid place-items-center shrink-0 size-7 rounded-full bg-(--w-plate) text-sm">
            {i + 1}
          </span>
          <span className="pt-0.5">{step}</span>
        </li>
      ))}
    </ol>
  </div>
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
        description:
          youSee === 'taken'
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
 * Why someone running a list can't have a choice: a surprise keeps what's bought from
 * them (the server sends none of it), and with no one else running the list, nobody else
 * adds things. Givers never hear what's bought, and aren't shown it at all.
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

/**
 * In a few words, what you hear about a list, short enough for one line: "bought items",
 * "bought & new items", "bought, new, & questions"
 */
export const notifySummary = (notify: ListNotify, role: Role) => {
  const on = KEYS.filter((k) => notify.on[k] && notify.can[k]);
  if (on.length === 0) return 'off';
  const words = {
    bought: 'bought',
    added: 'new',
    questions: role === 'admin' ? 'questions' : 'answers',
  };
  const said = on.map((k) => words[k]);
  // "bought" and "new" need a noun when they come last
  if (on.at(-1) !== 'questions') said[said.length - 1] += ' items';
  if (said.length === 1) return said[0];
  if (said.length === 2) return said.join(' & ');
  return `${said.slice(0, -1).join(', ')}, & ${said.at(-1)}`;
};

/**
 * Changing what you hear about a list, saved as soon as it's picked. The choices only
 * show once this device has notifications (see `NotifyChoices`).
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
      on ? 'bg-(--w-rose)' : 'bg-(--w-line)',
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
 * They're what this device will hear, so until it has notifications they're covered by
 * `TurnOnNotifications`, which asks the browser; once it says yes they show as saved.
 */
export const NotifyChoices: FC<{
  notify: ListNotify;
  role: Role;
  /** How much of what's bought you see; not known on the notifications page */
  youSee?: WishList['youSee'];
  onChange: (next: Notify) => void;
  disabled?: boolean;
}> = ({ notify, role, youSee, onChange, disabled }) => {
  const device = useDevicePush();
  if (device.state === 'checking') return null;
  if (device.state !== 'on') return <TurnOnNotifications />;
  return (
    <div
      className={cn(
        'flex flex-col gap-2.5',
        disabled && 'opacity-60',
      )}
      role="group"
      aria-label="what you hear about"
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
          const why = role === 'admin' ? unavailableWhy[key] : undefined;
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
              onChange({ ...notify.on, [key]: !notify.on[key] })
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
