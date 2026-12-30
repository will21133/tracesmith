// Start page: project list.
import { UpdateNote } from './UpdateNote.tsx';
import { useEffect, useRef, useState } from 'react';
import { FileUp, FolderOpen, Plus, MoreHorizontal, BookOpen, Plug } from 'lucide-react';
import { api, type ProjectInfo } from './api.ts';
import { errText, getLang, setLang, t, useLang } from './i18n.ts';
import { Confirm, Menu, toast } from './ui.tsx';
import { AIDialog } from './dialogs.tsx';
import { emptyProject } from '../../core/model.ts';
import { imageFromFile } from './dialogs.tsx';
import exampleEn from './images/example-en.png';
import exampleZh from './images/example-zh.png';
import { DesktopLink, ONLINE } from './online.tsx';

export function Home({ onOpen }: { onOpen: (id: string) => void }) {
  const lang = useLang();
  const [list, setList] = useState<ProjectInfo[] | null>(null);
  const [confirm, setConfirm] = useState<ProjectInfo | null>(null);
  const [ai, setAi] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const load = () => api.list().then(setList, (e) => toast(errText(e), 'error'));
  useEffect(() => {
    const ai = () => setAi(true);
    window.addEventListener('tracesmith:ai', ai);
    return () => window.removeEventListener('tracesmith:ai', ai);
  }, []);
  useEffect(() => {
    load();
  }, []);

  const create = async (example: boolean) => {
    try {
      const r = await api.create({ example, lang: getLang(), name: example ? undefined : t('untitled') });
      onOpen(r.id);
    } catch (e) {
      toast(errText(e), 'error');
    }
  };

  const openFile = async (f: File) => {
    try {
      if (/\.(tracesmith|json)$/i.test(f.name)) {
        const r = await api.importProject(await f.text());
        onOpen(r.id);
        return;
      }
      // An image: new project with it
      const image = await imageFromFile(f);
      const name = f.name.replace(/\.[^.]+$/, '');
      const p = { ...emptyProject(name), image };
      const r = await api.create({ lang: getLang(), name });
      const got = await api.get(r.id);
      await api.put(r.id, p, got.rev);
      onOpen(r.id);
    } catch (e) {
      toast(errText(e), 'error');
    }
  };

  const fmt = (ms: number) => new Date(ms).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div className="home">
      <header className="home-bar">
        <span className="brand">
          <Logo /> Tracesmith
        </span>
        <span className="spacer" />
        {ONLINE ? <DesktopLink app="tracesmith" className="tb-btn" size={15} /> : (<button type="button" className="tb-btn" onClick={() => setAi(true)}>
          <Plug size={15} />
          {t('connectAI')}
        </button>)}
        {!ONLINE && (<button type="button" className="tb-btn" onClick={() => api.openDataFolder().catch((e) => toast(errText(e), 'error'))}>
          <FolderOpen size={15} />
          {t('dataFolder')}
        </button>)}
        <button type="button" className="tb-btn lang" onClick={() => setLang(getLang() === 'zh' ? 'en' : 'zh')}>
          {lang === 'zh' ? 'EN' : '中文'}
        </button>
      </header>
      <main className="home-main">
        <div className="home-actions">
          <h1>{t('projects')}</h1>
          <span className="spacer" />
          <button type="button" className="btn" onClick={() => file.current?.click()}>
            <FileUp size={14} />
            {t('openFile')}
          </button>
          <input ref={file} type="file" hidden accept=".tracesmith,.json,.png,.jpg,.jpeg" onChange={(e) => (e.target.files?.[0] && openFile(e.target.files[0]), (e.target.value = ''))} />
          <button type="button" className="btn" onClick={() => create(true)}>
            <BookOpen size={14} />
            {t('openExample')}
          </button>
          <button type="button" className="btn primary" onClick={() => create(false)}>
            <Plus size={14} />
            {t('newProject')}
          </button>
        </div>
        {list && list.length === 0 && (
          <div className="home-empty">
            <p>{t('emptyHome')}</p>
            <figure className="home-example">
              <button type="button" onClick={() => void create(true)}>
                <img src={getLang() === 'zh' ? exampleZh : exampleEn} width={1137} height={798} alt="" />
                <span>{getLang() === 'zh' ? '示例：把一张图表读回成数字。点图片打开。' : 'Example: a published chart being turned back into numbers. Click to open it.'}</span>
              </button>
            </figure>
          </div>
        )}
        {list && list.length > 0 && (
          <table className="projects">
            <thead>
              <tr>
                <th>{t('name')}</th>
                <th>{t('image')}</th>
                <th className="num-col">{t('datasets')}</th>
                <th className="num-col">{t('points')}</th>
                <th>{t('modified')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} onClick={() => onOpen(p.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && onOpen(p.id)}>
                  <td className="pname">{p.name}</td>
                  <td className="muted">{p.image ?? '—'}</td>
                  <td className="num-col">{p.datasets}</td>
                  <td className="num-col">{p.points}</td>
                  <td className="muted">{fmt(p.modified)}</td>
                  <td className="row-actions" onClick={(e) => e.stopPropagation()}>
                    <Menu
                      trigger={(open) => (
                        <button type="button" className="icon-btn" onClick={open} aria-label={t('more')}>
                          <MoreHorizontal size={15} />
                        </button>
                      )}
                      items={[
                        { label: t('open'), run: () => onOpen(p.id) },
                        { label: t('duplicate'), run: () => api.duplicate(p.id, getLang()).then(load, (e) => toast(errText(e), 'error')) },
                        { label: t('delete'), danger: true, run: () => setConfirm(p) },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </main>
      <footer className="home-foot muted small">
        <UpdateNote app="Tracesmith" /> · GPL-3.0 ·{' '}
        <a href="https://github.com/will21133/tracesmith" target="_blank" rel="noreferrer">
          GitHub
        </a>
      </footer>
      {confirm && (
        <Confirm
          title={t('deleteProjectQ', { name: confirm.name })}
          body={t('deleteProjectBody')}
          danger
          onConfirm={() => api.remove(confirm.id).then(load, (e) => toast(errText(e), 'error'))}
          onClose={() => setConfirm(null)}
        />
      )}
      {ai && <AIDialog onClose={() => setAi(false)} />}
    </div>
  );
}

export function Logo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <rect x="1" y="1" width="22" height="22" rx="5" fill="#3B2F5C" />
      <path d="M5.5 5.5v13h13" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M7.5 15.5c3-1 5-6 10-8.5" stroke="#B9A6F0" strokeWidth="1.4" fill="none" strokeDasharray="1.6 1.6" strokeLinecap="round" />
      <circle cx="12.5" cy="10.9" r="2.6" stroke="#fff" strokeWidth="1.3" fill="none" />
      <path d="M12.5 7.3v1.4M12.5 13.1v1.4M8.9 10.9h1.4M14.7 10.9h1.4" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}
