import { useState } from 'react';
import { Am, Avatar } from '../components/ui';
import { CardIcon } from '../components/CardIcon';
import { useAction } from '../lib/hooks';
import { threadFor } from '../lib/threads';
import { store } from '../store';
import type { EqubCtx } from './EqubView';

const MAX = 500;
const HOME_SHOWN = 3;

function when(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day}, ${time}`;
}

/** The equb's shared board: short notes any member can post for everyone to read. */
export function BoardTab({ ctx }: { ctx: EqubCtx }) {
  const { bundle, self } = ctx;
  const { equb, members, notes } = bundle;
  const [text, setText] = useState('');
  const post = useAction();

  const byId = new Map(members.map((m) => [m.id, m]));
  const sorted = [...notes].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    void post.run(async () => {
      await store.postNote(equb.id, body);
      setText('');
    });
  };

  return (
    <div className="page board-page">
      <section className="panel">
        <h1>
          Board <Am block>የጋራ ሰሌዳ</Am>
        </h1>
        <p className="muted">A shared notice board. Anything you post here, every member sees.</p>
        <div className="board-compose">
          <Avatar name={self.displayName} color={threadFor(self.position).color} />
          <div className="board-compose-field">
            <textarea
              value={text}
              maxLength={MAX}
              placeholder="Write a note for the group…"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submit();
              }}
              rows={3}
            />
            <div className="board-compose-foot">
              <span className="muted">{text.length}/{MAX} · ⌘+Enter</span>
              <button className="btn primary small" type="button" onClick={submit} disabled={post.busy || !text.trim()}>
                {post.busy ? 'Posting…' : 'Post'} <Am>ለጥፍ</Am>
              </button>
            </div>
            {post.error && <p className="bad">{post.error}</p>}
          </div>
        </div>
      </section>

      <section className="panel board-list">
        {sorted.length === 0 ? (
          <p className="muted">No notes yet. Be the first to write one.</p>
        ) : (
          <ol className="board-notes">
            {sorted.map((n) => {
              const m = byId.get(n.memberId);
              const name = m?.displayName ?? 'A member';
              const isOrg = m?.id === equb.organizerId;
              return (
                <li key={n.id} className="board-note">
                  <Avatar name={name} color={threadFor(m?.position ?? 0).color} />
                  <div className="board-note-body">
                    <div className="board-note-head">
                      <b>{name}</b>
                      {isOrg && <span className="chip">Organizer</span>}
                      <time className="muted" dateTime={n.createdAt ?? undefined}>{when(n.createdAt)}</time>
                    </div>
                    <p className="board-note-text">{n.text}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}

/** A compact board panel for the Home page: a one-line composer and the latest few notes. */
export function HomeBoard({ ctx }: { ctx: EqubCtx }) {
  const { bundle, self } = ctx;
  const { equb, members, notes } = bundle;
  const [text, setText] = useState('');
  const post = useAction();

  const byId = new Map(members.map((m) => [m.id, m]));
  const sorted = [...notes].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  const shown = sorted.slice(0, HOME_SHOWN);
  const more = sorted.length - shown.length;

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    void post.run(async () => {
      await store.postNote(equb.id, body);
      setText('');
    });
  };

  return (
    <section className="panel home-board">
      <div className="home-board-head">
        <div className="card-head">
          <CardIcon name="board" tone="violet" />
          <h2>
            Board <Am>ሰሌዳ</Am>
          </h2>
        </div>
        <a className="muted" href={`#/e/${equb.id}/board`}>
          Open board
        </a>
      </div>
      <div className="home-board-compose">
        <Avatar name={self.displayName} color={threadFor(self.position).color} />
        <input
          className="home-board-input"
          value={text}
          maxLength={MAX}
          placeholder="Write a note…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button className="btn primary small" type="button" onClick={submit} disabled={post.busy || !text.trim()}>
          {post.busy ? '…' : 'Post'}
        </button>
      </div>
      {post.error && <p className="bad">{post.error}</p>}
      {shown.length === 0 ? (
        <p className="muted home-board-empty">No notes yet. Write the first one for the group.</p>
      ) : (
        <ol className="board-notes home-board-notes">
          {shown.map((n) => {
            const m = byId.get(n.memberId);
            const name = m?.displayName ?? 'A member';
            const isOrg = m?.id === equb.organizerId;
            return (
              <li key={n.id} className="board-note">
                <Avatar name={name} color={threadFor(m?.position ?? 0).color} />
                <div className="board-note-body">
                  <div className="board-note-head">
                    <b>{name}</b>
                    {isOrg && <span className="chip">Organizer</span>}
                    <time className="muted" dateTime={n.createdAt ?? undefined}>{when(n.createdAt)}</time>
                  </div>
                  <p className="board-note-text">{n.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {more > 0 && (
        <a className="home-board-more" href={`#/e/${equb.id}/board`}>
          See all {sorted.length} notes
        </a>
      )}
    </section>
  );
}
