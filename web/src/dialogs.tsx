// Import, export and "connect AI" dialogs.
import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { api, type Info, type Saved } from './api.ts';
import { errText, getLang, t } from './i18n.ts';
import { Modal, Row, Segmented, TextInput, toast } from './ui.tsx';

export { imageFromFile } from './pixels.ts';

export function savedToast(s: Saved) {
  toast(t('savedTo', { path: s.name }), 'info', { label: t('showInFolder'), run: () => api.reveal(s.path).catch(() => {}) });
}

export function ExportDialog({ projectId, name, flush, onClose }: { projectId: string; name: string; flush: () => Promise<void>; onClose: () => void }) {
  const [layout, setLayout] = useState<'pairs' | 'long'>(() => (localStorage.getItem('tracesmith.layout') as any) || 'pairs');
  const [file, setFile] = useState(name);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      localStorage.setItem('tracesmith.layout', layout);
      await flush();
      savedToast(await api.exportCsv(projectId, { layout, fileName: file.trim() || name }));
      onClose();
    } catch (e) {
      toast(errText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={t('exportTitle')}
      onClose={onClose}
      width={440}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('cancel')}
          </button>
          <button type="button" className="btn primary" disabled={busy} onClick={run}>
            {t('export')}
          </button>
        </>
      }
    >
      <Row label={t('format')}>
        <Segmented value={layout} options={[{ value: 'pairs', label: t('layoutPairs') }, { value: 'long', label: t('layoutLong') }]} onChange={setLayout} />
      </Row>
      <Row label={t('fileName')}>
        <TextInput value={file} onChange={setFile} />
      </Row>
    </Modal>
  );
}

function CopyBlock({ text }: { text: string }) {
  return (
    <div className="code">
      <pre>{text}</pre>
      <button type="button" className="icon-btn" title={t('copy')} aria-label={t('copy')} onClick={() => navigator.clipboard?.writeText(text).then(() => toast(t('copied')), () => {})}>
        <Copy size={13} />
      </button>
    </div>
  );
}

export function AIDialog({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<Info | null>(null);
  useEffect(() => {
    api.info().then(setInfo, (e) => toast(errText(e), 'error'));
  }, []);
  const json = info ? JSON.stringify({ mcpServers: { tracesmith: { command: info.mcp.command, args: info.mcp.args, env: info.mcp.env } } }, null, 2) : '';
  const q = (s: string) => (/[\s"'\\]/.test(s) ? `"${s.replace(/(["\\])/g, '\\$1')}"` : s);
  const cli = info ? `claude mcp add tracesmith ${Object.entries(info.mcp.env).map(([k, v]) => `-e ${k}=${q(v)}`).join(' ')} -- ${[info.mcp.command, ...info.mcp.args].map(q).join(' ')}` : '';
  return (
    <Modal title={t('aiTitle')} onClose={onClose} width={640}>
      <p>{t('aiIntro')}</p>
      {info && (
        <>
          <h3>{t('claudeDesktop')}</h3>
          <p className="muted small">{t('claudeDesktopHint')}</p>
          <CopyBlock text={json} />
          <h3>{t('claudeCode')}</h3>
          <CopyBlock text={cli} />
          <h3>{t('tryAsking')}</h3>
          <p className="quote">{t('aiExample')}</p>
        </>
      )}
    </Modal>
  );
}
