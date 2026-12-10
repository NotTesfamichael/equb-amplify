import { useState } from 'react';
import { wonRound } from '../../shared/model';
import { Am, Avatar, Notice } from '../components/ui';
import { gregDate } from '../lib/format';
import { useAction } from '../lib/hooks';
import { threadFor } from '../lib/threads';
import { store } from '../store';
import type { EqubCtx } from './EqubView';

export function MembersTab({ ctx }: { ctx: EqubCtx }) {
  const { bundle, isOrganizer } = ctx;
  const { equb } = bundle;
  const link = `${location.origin}${location.pathname}#/join/${equb.inviteCode}`;
  const [copied, setCopied] = useState(false);
  const open = useAction();
  const members = [...bundle.members].sort((a, b) => a.position - b.position);
  const message = `Join our equb "${equb.name}" on Equb: ${link} (invite code ${equb.inviteCode}) / ዕቁባችንን ይቀላቀሉ`;

  return (
    <div className="page">
      <header className="page-head">
        <h1>
          Members <Am block>አባላት</Am>
        </h1>
      </header>

      {equb.status === 'forming' ? (
        <section className="panel invite">
          <h2>
            Invite people <Am block>ሰዎችን ይጋብዙ</Am>
          </h2>
          <p>Send this code or link. People can join until the first round opens; after that the member list is fixed.</p>
          <div className="invite-code code">{equb.inviteCode}</div>
          <div className="actions-row">
            <button
              type="button"
              className="btn"
              onClick={() => {
                void navigator.clipboard?.writeText(link);
                setCopied(true);
              }}
            >
              {copied ? 'Link copied' : 'Copy invite link'}
            </button>
            <a className="btn" href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
              Share on Telegram
            </a>
            <a className="btn" href={`sms:?&body=${encodeURIComponent(message)}`}>
              Send by SMS
            </a>
          </div>
          {isOrganizer && (
            <>
              <p className="muted">
                {members.length} {members.length === 1 ? 'member' : 'members'} so far, so the equb runs {members.length} rounds and each pot is{' '}
                {(equb.amount * members.length).toLocaleString('en-US')} birr.
              </p>
              <button className="btn primary" type="button" disabled={open.busy || members.length < 2} onClick={() => void open.run(() => store.openRound(equb.id))}>
                Everyone's in: open round 1
              </button>
              {open.error && <Notice kind="error">{open.error}</Notice>}
            </>
          )}
        </section>
      ) : (
        <Notice>This equb has started, so the member list is fixed.</Notice>
      )}

      <section className="panel">
        <ul className="member-list">
          {members.map((m) => {
            const won = wonRound(bundle, m.id);
            return (
              <li key={m.id}>
                <Avatar name={m.displayName} color={threadFor(m.position).color} />
                <span className="who">
                  {m.displayName}
                  <small className="muted">
                    {m.id === equb.organizerId ? 'Organizer · ' : ''}joined {gregDate(m.joinedAt.slice(0, 10))}
                  </small>
                </span>
                {m.phone && isOrganizer && <a href={`tel:${m.phone.replace(/\s/g, '')}`}>{m.phone}</a>}
                {won ? <span className="pill won">Won round {won}</span> : <span className="pill">Waiting for the pot</span>}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
