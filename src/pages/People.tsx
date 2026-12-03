import { useMemo, useState, type FormEvent } from 'react';
import { useData, useInviteMember, useMembers, useNewMemberLink, useRevokeMember, useSetMemberGroups } from '../api/hooks.ts';
import { buildInviteLink, getSession } from '../api/session.ts';
import type { Group, Member } from '../api/types.ts';
import { PageHeader } from '../components/Layout.tsx';
import { Ban, Copy, Forward, LinkIcon, Plus, Share, Users } from '../components/icons.tsx';
import { useToast } from '../components/toast.tsx';
import { Button, Card, Field, inputClass, Sheet, Spinner } from '../components/ui.tsx';
import { copyText } from '../components/voucher-bits.tsx';
import { errorMessage, useI18n } from '../i18n/index.tsx';

const NEW_GROUP = '__new__';

type Groups = Map<string, Group>;

function Badges({ member, isMe }: { member: Member; isMe: boolean }) {
  const { t } = useI18n();
  return (
    <>
      {isMe && <span className="text-sm text-slate-500">({t('people.you')})</span>}
      {member.role === 'admin' && (
        <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800">{t('settings.admin')}</span>
      )}
      {!member.active && (
        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">{t('people.revoked')}</span>
      )}
    </>
  );
}

/** Names of the member's groups that the admin knows; other groups are not shown. */
function GroupChips({ member, groups }: { member: Member; groups: Groups }) {
  const known = member.groups.filter((id) => groups.has(id));
  if (!known.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      {known.map((id) => (
        <span key={id} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
          {groups.get(id)!.name}
        </span>
      ))}
    </div>
  );
}

function ErrorText({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p className="text-sm font-medium text-red-700" role="alert">
      {text}
    </p>
  );
}

/** A new personal link, shown once. Built here from this device's API address. */
function LinkResult({ name, token, onDone }: { name: string; token: string; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const link = buildInviteLink(getSession()?.apiUrl || '', token);

  const copy = async () => {
    if (await copyText(link)) toast(t('common.copied'));
  };

  const share = async () => {
    if (typeof navigator.share !== 'function') return copy();
    try {
      await navigator.share({ title: t('app.name'), text: t('people.shareText'), url: link });
    } catch (err) {
      // Closing the share menu is not an error; anything else falls back to copying.
      if (!(err instanceof DOMException && err.name === 'AbortError')) await copy();
    }
  };

  return (
    <div className="space-y-4">
      <Field label={t('people.link')}>
        <textarea
          readOnly
          dir="ltr"
          rows={3}
          value={link}
          onFocus={(e) => e.target.select()}
          className={`${inputClass} resize-none py-2 font-mono text-xs break-all`}
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={share}>
          <Share /> {t('people.share')}
        </Button>
        <Button variant="secondary" onClick={copy}>
          <Copy /> {t('common.copy')}
        </Button>
      </div>
      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">{t('people.linkWarning', { name })}</p>
      <Button variant="ghost" className="w-full" onClick={onDone}>
        {t('people.done')}
      </Button>
    </div>
  );
}

function InviteSheet({ groups, onClose }: { groups: Group[]; onClose: () => void }) {
  const { t } = useI18n();
  const invite = useInviteMember();
  const [name, setName] = useState('');
  const [groupId, setGroupId] = useState(groups.length ? groups[0].id : NEW_GROUP);
  const [newGroup, setNewGroup] = useState('');
  const [admin, setAdmin] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ name: string; token: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError(t('errors.invalidField', { field: t('people.name') }));
    if (groupId === NEW_GROUP && !newGroup.trim()) return setError(t('errors.invalidField', { field: t('people.newGroupName') }));
    try {
      const group = groupId === NEW_GROUP ? { new_group_name: newGroup.trim() } : { group_id: groupId };
      const r = await invite.mutateAsync({ name: name.trim(), ...group, admin });
      setResult({ name: r.member.name, token: r.token });
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  return (
    <Sheet open title={result ? t('people.linkTitle', { name: result.name }) : t('people.inviteTitle')} onClose={onClose}>
      {result ? (
        <LinkResult name={result.name} token={result.token} onDone={onClose} />
      ) : (
        <form noValidate onSubmit={submit} className="space-y-4">
          <Field label={t('people.name')}>
            <input
              className={inputClass}
              value={name}
              maxLength={80}
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
              placeholder={t('people.namePlaceholder')}
            />
          </Field>
          <Field label={t('people.group')}>
            <select className={inputClass} value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
              <option value={NEW_GROUP}>{t('people.newGroup')}</option>
            </select>
          </Field>
          {groupId === NEW_GROUP && (
            <Field label={t('people.newGroupName')} hint={t('people.newGroupHint')}>
              <input className={inputClass} value={newGroup} maxLength={80} onChange={(e) => setNewGroup(e.target.value)} />
            </Field>
          )}
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" className="size-5 shrink-0 accent-teal-700" checked={admin} onChange={(e) => setAdmin(e.target.checked)} />
            <span>{t('people.adminToggle')}</span>
          </label>
          <ErrorText text={error} />
          <Button type="submit" className="w-full" disabled={invite.isPending}>
            {invite.isPending ? <Spinner /> : t('people.createLink')}
          </Button>
        </form>
      )}
    </Sheet>
  );
}

/** Checkboxes for the admin's groups. Groups the admin is not in are kept by the server. */
function GroupsForm({ member, groups, onCancel, onDone }: { member: Member; groups: Group[]; onCancel: () => void; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const save = useSetMemberGroups();
  const [checked, setChecked] = useState(() => new Set(member.groups));
  const [error, setError] = useState('');
  const others = member.groups.filter((id) => !groups.some((g) => g.id === id)).length;

  const toggle = (id: string, on: boolean) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const add = groups.filter((g) => checked.has(g.id) && !member.groups.includes(g.id)).map((g) => g.id);
    const remove = groups.filter((g) => !checked.has(g.id) && member.groups.includes(g.id)).map((g) => g.id);
    if (!others && !groups.some((g) => checked.has(g.id))) return setError(t('errors.last_group'));
    if (!add.length && !remove.length) return onDone();
    try {
      await save.mutateAsync({ id: member.id, add, remove });
      toast(t('form.saved'));
      onDone();
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <div className="divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
        {groups.map((g) => (
          <label key={g.id} className="flex min-h-12 items-center gap-3 px-3">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-teal-700"
              checked={checked.has(g.id)}
              onChange={(e) => toggle(g.id, e.target.checked)}
            />
            <span>{g.name}</span>
          </label>
        ))}
      </div>
      {others > 0 && <p className="text-sm text-slate-600">{t('people.otherGroups', { name: member.name })}</p>}
      <ErrorText text={error} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? <Spinner /> : t('common.save')}
        </Button>
      </div>
    </form>
  );
}

type View = 'menu' | 'newLink' | 'revoke' | 'groups';

function MemberSheet({
  member,
  isMe,
  groups,
  groupById,
  onClose,
}: {
  member: Member;
  isMe: boolean;
  groups: Group[];
  groupById: Groups;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const newLink = useNewMemberLink();
  const revoke = useRevokeMember();
  const [view, setView] = useState<View>('menu');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');

  const go = (v: View) => {
    setError('');
    setView(v);
  };

  const createLink = async () => {
    setError('');
    try {
      setToken((await newLink.mutateAsync({ id: member.id })).token);
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  const revokeAccess = async () => {
    setError('');
    try {
      await revoke.mutateAsync({ id: member.id });
      toast(t('people.revokedDone'));
      onClose();
    } catch (err) {
      setError(errorMessage(err, t));
    }
  };

  const title = token
    ? t('people.linkTitle', { name: member.name })
    : view === 'groups'
      ? t('people.groupsTitle', { name: member.name })
      : member.name;

  return (
    <Sheet open title={title} onClose={onClose}>
      {token ? (
        <LinkResult name={member.name} token={token} onDone={onClose} />
      ) : view === 'groups' ? (
        <GroupsForm member={member} groups={groups} onCancel={() => go('menu')} onDone={onClose} />
      ) : view === 'newLink' || view === 'revoke' ? (
        <div className="space-y-4">
          <p>
            {view === 'revoke'
              ? t('people.revokeConfirm', { name: member.name })
              : t(member.active ? 'people.newLinkConfirm' : 'people.newLinkRestore', { name: member.name })}
          </p>
          {view === 'newLink' && isMe && <p className="text-sm text-slate-600">{t('people.newLinkSelf')}</p>}
          <ErrorText text={error} />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => go('menu')}>
              {t('common.cancel')}
            </Button>
            {view === 'revoke' ? (
              <Button variant="danger" onClick={revokeAccess} disabled={revoke.isPending}>
                {revoke.isPending ? <Spinner /> : <Ban />} {t('people.revoke')}
              </Button>
            ) : (
              <Button onClick={createLink} disabled={newLink.isPending}>
                {newLink.isPending ? <Spinner /> : <LinkIcon />} {t('people.newLink')}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badges member={member} isMe={isMe} />
            </div>
            <GroupChips member={member} groups={groupById} />
            {!member.active && <p className="mt-2 text-sm text-slate-600">{t('people.revokedHint')}</p>}
          </div>
          <div className="grid gap-2">
            <Button variant={member.active ? 'secondary' : 'primary'} onClick={() => go('newLink')}>
              <LinkIcon /> {t('people.newLink')}
            </Button>
            <Button variant="secondary" onClick={() => go('groups')}>
              <Users /> {t('people.groups')}
            </Button>
            {member.active && !isMe && (
              <Button variant="danger" onClick={() => go('revoke')}>
                <Ban /> {t('people.revoke')}
              </Button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** Settings ▸ People: admins invite members, make new links, revoke access and set groups. */
export function People() {
  const { t } = useI18n();
  const data = useData();
  const isAdmin = data.me.role === 'admin';
  const members = useMembers();
  const [inviting, setInviting] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const groupById = useMemo(() => new Map(data.groups.map((g) => [g.id, g])), [data.groups]);

  // You first, then everyone else in sheet order, revoked members last.
  const list = useMemo(() => {
    const rank = (m: Member) => (m.id === data.me.id ? 0 : m.active ? 1 : 2);
    return [...(members.data?.members || [])].sort((a, b) => rank(a) - rank(b));
  }, [members.data, data.me.id]);
  const selected = list.find((m) => m.id === selectedId);

  if (!isAdmin) {
    return (
      <>
        <PageHeader title={t('people.title')} back />
        <Card>
          <p className="text-slate-700">{t('people.adminsOnly')}</p>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t('people.title')}
        back
        actions={
          <Button variant="ghost" onClick={() => setInviting(true)}>
            <Plus /> {t('people.invite')}
          </Button>
        }
      />
      <p className="mb-3 px-1 text-sm text-slate-600">{t('people.hint')}</p>

      {members.isPending ? (
        <p className="flex items-center justify-center gap-2 py-10 text-slate-600">
          <Spinner className="text-teal-700" /> {t('common.loading')}
        </p>
      ) : members.error && !members.data ? (
        <Card className="space-y-3 text-center">
          <p className="text-slate-700">{errorMessage(members.error, t)}</p>
          <Button variant="secondary" onClick={() => members.refetch()} disabled={members.isFetching}>
            {members.isFetching ? <Spinner /> : t('common.retry')}
          </Button>
        </Card>
      ) : (
        <Card className="divide-y divide-slate-100 p-1">
          {list.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedId(m.id)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-start active:bg-slate-100 ${m.active ? '' : 'opacity-60'}`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 font-semibold break-words">{m.name}</span>
                  <Badges member={m} isMe={m.id === data.me.id} />
                </div>
                <GroupChips member={m} groups={groupById} />
              </div>
              <Forward className="shrink-0 text-slate-400" />
            </button>
          ))}
        </Card>
      )}

      {inviting && <InviteSheet groups={data.groups} onClose={() => setInviting(false)} />}
      {selected && (
        <MemberSheet
          key={selected.id}
          member={selected}
          isMe={selected.id === data.me.id}
          groups={data.groups}
          groupById={groupById}
          onClose={() => setSelectedId('')}
        />
      )}
    </>
  );
}
