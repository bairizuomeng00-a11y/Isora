import { listSeparator, tr } from '../shared/i18n';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  FolderOpen,
  Library,
  Plus,
  Puzzle,
  Settings2,
  Trash2,
} from 'lucide-react';
import { api, cmd, Button, Dialog, Empty, Header, Icon, Select, Switch, Tabs, useApp } from './common';
import './extensions.css';

type Installed = {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  loaded: boolean;
  popup: boolean;
  options: string;
  error?: string;
};
type Candidate = {
  id: string;
  name: string;
  version: string;
  defaultEnabled: boolean;
  permissions: string[];
  icon: string;
  available: boolean;
};

function Mark({ item }: { item?: Candidate }) {
  return item?.icon ? (
    <img src={item.icon} alt="" width={35} height={35} className="extension-mark" />
  ) : (
    <span className="extension-mark">
      <Puzzle size={20} />
    </span>
  );
}
function Text({ item, children }: { item: Installed | Candidate; children: React.ReactNode }) {
  return (
    <div className="fill extension-title">
      <div className="row">
        <strong className="cut" title={item.name}>
          {item.name}
        </strong>
        <span className="muted extension-version">{item.version}</span>
      </div>
      {children}
    </div>
  );
}

export function Extensions({ id, inside = false }: { id?: string; inside?: boolean }) {
  const a = useApp();
  const [selected, select] = useState(id || a.envs[0]?.id || '');
  const [tab, change] = useState('container');
  const [items, installations] = useState<Installed[]>([]);
  const [catalog, library] = useState<Candidate[]>([]);
  const [pending, work] = useState('');
  const busy = !!pending,
    shared = tab === 'library';
  const lock = useRef(false);
  const profile = a.envs.find((x: any) => x.id === selected);
  const live = a.live[selected];
  const running = !!live?.running && !live.external;
  const candidates = catalog.filter((x) => !items.some((i) => i.id === x.id));
  const content = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!inside && !profile) select(a.envs[0]?.id || '');
  }, [profile, inside, a.envs]);
  useEffect(() => {
    let active = true;
    setReady(false);
    Promise.all([profile ? cmd('listExt', { id: selected }) : Promise.resolve([]), cmd('extLibrary')])
      .then(([next, available]) => {
        if (active) {
          installations(next);
          library(available);
          setReady(true);
        }
      })
      .catch((e) => {
        if (active) {
          installations([]);
          library([]);
          setReady(true);
          a.fail(e);
        }
      });
    return () => {
      active = false;
    };
  }, [selected, profile?.id, running]);
  useEffect(() => {
    content.current?.scrollTo(0, 0);
  }, [tab, selected]);

  async function action(key: string, fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    work(key);
    try {
      await fn();
    } catch (e) {
      a.fail(e);
    } finally {
      work('');
      lock.current = false;
    }
  }
  const edit = (kind: string, ext?: string) =>
    action(kind, async () => {
      if (!profile) return;
      const next: Installed[] = await cmd('editExt', { id: selected, action: kind, ext });
      installations(next);
      const row = next.find((e) => e.id === ext);
      if (row?.error) a.toast(tr('扩展未能载入，请查看扩展详情'), true);
      else if (kind === 'adopt' || (kind === 'add' && next.length > items.length))
        a.toast(
          running ? tr('已启用，刷新页面后生效') : tr('已为「{0}」启用，下次开启时载入', profile.name),
        );
    });
  const open = (ext: string, options = false) =>
    action('open', async () => {
      if ((!running || a.active !== selected) && !(await a.enter(profile))) return;
      const loaded: Installed[] = await cmd('listExt', { id: selected });
      const row = loaded.find((x) => x.id === ext);
      if (!row?.loaded) throw Error(row?.error || tr('请重新开启容器以载入扩展'));
      a.close();
      await cmd('extension', { spaceId: selected, ext, options });
    });
  const addHere = async () => {
    if (!profile) return;
    if (running) return edit('add');
    if ((await a.enter(profile)) && (await api.envStatusAll())[selected]?.running)
      a.show('extensions', { id: selected });
  };
  const importFile = () =>
    action('import', async () => {
      const added = await cmd('extImport');
      if (!added) return;
      library(await cmd('extLibrary'));
      change('library');
      a.toast(tr('「{0}」已加入扩展库', added.name));
    });
  const manage = (kind: string, ext: string, enabled?: boolean) =>
    action('library', async () => {
      library(await cmd('extLibraryEdit', { action: kind, ext, enabled }));
      if (kind === 'default')
        a.toast(
          enabled ? tr('之后新建的容器会自动启用此扩展') : tr('已取消新容器默认启用，已有容器不受影响'),
        );
    });
  function copyID(ext: string) {
    void a.guard(async () => {
      await cmd('copyExtId', { ext });
      a.toast(tr('已复制扩展 ID'));
    });
  }
  const importer = (
    <Button
      className="primary"
      data-action="ext-import"
      title={tr('从 ZIP 或扩展文件夹导入')}
      icon={Plus}
      disabled={busy}
      busy={pending === 'import'}
      onClick={importFile}
    >
      {tr('导入扩展')}
    </Button>
  );
  const toolbar = (
    <div className="extension-tools row" data-view={tab}>
      <Tabs
        value={tab}
        set={change}
        items={[
          ['container', tr('容器扩展'), Puzzle],
          ['library', tr('扩展库'), Library],
        ]}
      />
      <div className="fill" />
      {inside
        ? importer
        : profile && (
            <>
              <span className="row muted extension-state">
                <i className={'dot ' + (running ? 'green' : '')} />
                {running ? tr('运行中') : live?.external ? tr('外部 Chrome') : tr('已关闭')}
              </span>
              <Select
                aria-label={tr('管理扩展的容器')}
                value={selected}
                set={select}
                disabled={busy}
                items={a.envs.map((x: any) => [x.id, x.name])}
              />
            </>
          )}
    </div>
  );
  const adopt = (x: Candidate) => (
    <Button
      icon={Plus}
      data-action="ext-use"
      disabled={busy || !x.available || !!live?.external}
      onClick={() => edit('adopt', x.id)}
      title={tr('在「{0}」中启用', profile?.name)}
    >
      {tr('启用')}
    </Button>
  );
  const candidateRow = (x: Candidate) => {
    const added = items.find((i) => i.id === x.id);
    return (
      <div className="setting-row" data-candidate={x.id} key={x.id}>
        <Mark item={x} />
        <Text item={x}>
          {!x.available ? (
            <small className="error-text">{tr('文件缺失或清单已变更，请核对后重新导入')}</small>
          ) : (
            <small title={x.permissions.join(listSeparator()) || tr('无额外权限')}>
              {!profile
                ? tr('所有空间可用')
                : added
                  ? added.enabled
                    ? added.popup || added.options
                      ? tr('本容器已启用')
                      : tr('无独立页面')
                    : tr('本容器已关闭')
                  : tr('可在当前容器启用')}
            </small>
          )}
        </Text>
        {shared && (
          <Icon
            icon={Copy}
            title={tr('复制扩展 ID · {0}', x.name)}
            disabled={busy}
            onClick={() => copyID(x.id)}
          />
        )}
        {shared && (
          <span className="extension-default row" title={tr('只对之后新建的容器生效')}>
            <span>{tr('新容器默认启用')}</span>
            <Switch
              value={x.defaultEnabled}
              label={tr('{0} · 新容器默认启用', x.name)}
              set={(v: boolean) => manage('default', x.id, v)}
              disabled={busy || (!x.available && !x.defaultEnabled)}
            />
          </span>
        )}
        {profile &&
          (!added ? (
            adopt(x)
          ) : added.enabled && (added.popup || added.options) ? (
            <Button
              icon={ArrowUpRight}
              data-action="ext-library-open"
              title={tr('在当前容器打开扩展')}
              disabled={busy || !!live?.external || !!added.error}
              onClick={() => open(added.id)}
            >
              {tr('打开')}
            </Button>
          ) : added.enabled ? (
            <span className="extension-installed row">
              <Check size={14} />
              {tr('已启用')}
            </span>
          ) : (
            <Button
              disabled={busy || !x.available || !!live?.external}
              data-action="ext-enable"
              onClick={() => edit('toggle', x.id)}
            >
              {tr('启用')}
            </Button>
          ))}
        {shared && (
          <Icon
            icon={Trash2}
            title={tr('从扩展库移除')}
            disabled={busy}
            onClick={() =>
              a.confirm(
                tr('从扩展库移除「{0}」？', x.name),
                tr('新容器不再自动启用。已添加此扩展的容器和本机文件会保留。'),
                () => manage('remove', x.id),
                tr('移除'),
                true,
              )
            }
          />
        )}
      </div>
    );
  };
  const installedRow = (x: Installed) => {
    const item = catalog.find((i) => i.id === x.id);
    return (
      <div className="setting-row" key={x.id} data-installed={x.id}>
        <Mark item={item} />
        <Text item={x}>
          <small>
            {x.error
              ? tr('载入失败')
              : !x.enabled
                ? tr('已关闭')
                : x.loaded
                  ? tr('已载入')
                  : tr('下次启动时载入')}
            {item ? tr(' · 来自扩展库') : ''}
          </small>
          {x.error && <small className="error-text">{x.error}</small>}
        </Text>
        {x.enabled && (x.options || x.popup) && (
          <Button
            icon={ArrowUpRight}
            data-action="ext-open"
            disabled={busy || !!live?.external || !!x.error}
            title={tr('打开扩展页面')}
            onClick={() => open(x.id)}
          >
            {tr('打开')}
          </Button>
        )}
        {x.enabled && x.options && (
          <Icon
            icon={Settings2}
            title={tr('扩展选项')}
            disabled={busy || !!live?.external}
            onClick={() => open(x.id, true)}
          />
        )}
        <Switch value={x.enabled} set={() => edit('toggle', x.id)} label={x.name} disabled={busy} />
        <Icon
          icon={Trash2}
          title={tr('从当前容器移除')}
          disabled={busy}
          onClick={() =>
            a.confirm(
              tr('移除「{0}」？', x.name),
              tr('仅从本容器移除，保留扩展文件和其他容器的设置。'),
              () => edit('remove', x.id),
              tr('移除'),
              true,
            )
          }
        />
      </div>
    );
  };
  const body = (
    <div
      className={'extensions extension-panel ' + (inside ? 'extension-inside' : 'page-scroll')}
      ref={content}
    >
      {!ready ? null : shared ? (
        <>
          {catalog.length ? (
            <>
              <div className="extension-caption">
                <strong>{tr('所有空间共用')}</strong>
                <span>{tr('默认设置仅对之后新建的容器生效')}</span>
              </div>
              <div className="block">{catalog.map(candidateRow)}</div>
            </>
          ) : (
            <Empty
              icon={Library}
              title={tr('扩展库还是空的')}
              sub={tr('导入 ZIP 或包含 manifest.json 的文件夹，就可以在不同容器里启用。')}
            />
          )}
          <p className="extension-footnote">
            {tr('库中保留一份扩展文件。各容器分别保存启用状态和扩展数据。')}
          </p>
        </>
      ) : profile ? (
        <>
          {!!items.length && <div className="block">{items.map(installedRow)}</div>}
          {!!candidates.length && (
            <>
              <div className="extension-caption">
                <strong>{tr('可用扩展')}</strong>
                <span>{tr('启用仅影响当前容器')}</span>
              </div>
              <div className="block">{candidates.map(candidateRow)}</div>
            </>
          )}
          {!items.length && !candidates.length && (
            <Empty
              icon={Puzzle}
              title={tr('这个容器还没有扩展')}
              sub={tr('导入扩展后，可从扩展库选择在此容器中启用的插件。')}
            />
          )}
          <div className="extension-local row">
            <button
              type="button"
              data-action="ext-local"
              onClick={addHere}
              disabled={busy || !!live?.external}
              title={tr('只为当前容器载入，需保留原始文件夹')}
            >
              <FolderOpen size={15} />
              {running ? tr('载入已解压的扩展') : tr('进入容器以加载本地扩展')}
            </button>
            <span>{tr('仅此容器')}</span>
          </div>
          <p className="extension-footnote">
            {tr('内嵌 Chromium 支持部分 Chrome 扩展。网页上的扩展功能在刷新后生效。')}
          </p>
        </>
      ) : (
        <Empty icon={Puzzle} title={tr('请先创建一个容器')}>
          <Button onClick={() => a.show('editor')}>{tr('新建容器')}</Button>
        </Empty>
      )}
    </div>
  );
  return inside ? (
    <Dialog
      className="extension-dialog"
      busy={busy}
      width={610}
      title={tr('容器扩展 · {0}', profile?.name)}
    >
      {toolbar}
      {body}
    </Dialog>
  ) : (
    <section className="page extension-page">
      <Header title={tr('扩展管理')}>{importer}</Header>
      {toolbar}
      {body}
    </section>
  );
}
