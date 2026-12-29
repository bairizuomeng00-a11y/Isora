import { tr } from '../shared/i18n';
import { FlagText } from './region-flag';
import { useEffect, useState } from 'react';
import { Plus, Trash2, Save, CodeXml, Play, X } from 'lucide-react';
import { useApp, api, Button, Icon, Header, Field, Dialog, Select, error } from './common';

export function NodeEditor({ data: d }: any) {
  const a = useApp(),
    [value, set] = useState(d.n.rawYaml);
  return (
    <Dialog
      title={<FlagText text={tr('编辑节点 · {0}', d.n.name)} />}
      width={570}
      footer={
        <>
          <Button onClick={a.close}>{tr('取消')}</Button>
          <Button
            className="primary"
            onClick={() =>
              a.guard(async () => {
                await api.proxyUpdateNodeYaml(d.n.id, value);
                await a.refresh();
                a.close();
                a.toast(tr('已保存，重新启动容器后使用'));
              })
            }
          >
            {tr('保存')}
          </Button>
        </>
      }
    >
      <Field label={tr('节点 YAML')}>
        <textarea
          value={value}
          spellCheck={false}
          className="mono"
          rows={13}
          onChange={(e) => set(e.target.value)}
        />
      </Field>
      <p className="note">{tr('订阅刷新可能覆盖手动修改。请勿分享含凭据的配置。')}</p>
    </Dialog>
  );
}
export { Extensions } from './extensions';
export function Scripts() {
  const a = useApp(),
    [items, set] = useState<any[]>([]),
    [id, change] = useState(''),
    [name, n] = useState(''),
    [code, c] = useState(''),
    [env, pick] = useState(''),
    [output, result] = useState(''),
    [busy, b] = useState(false);
  const inFolder = a.envs.some((e: any) => e.id === env);
  useEffect(() => {
    if (env && !inFolder) {
      pick('');
      result('');
    }
  }, [env, inFolder]);
  const refresh = () => api.scriptList().then(set);
  useEffect(() => {
    refresh();
  }, []);
  const choose = (v?: any) => {
    change(v?.id || '');
    n(v?.name || '');
    c(v?.content || '');
    result('');
  };
  const save = () =>
    a.guard(async () => {
      if (!name.trim() && !code.trim()) throw Error(tr('请先填写脚本'));
      const v = id
        ? await api.scriptUpdate(id, { name: name.trim() || tr('未命名脚本'), content: code })
        : await api.scriptCreate(name.trim() || tr('未命名脚本'), code);
      change(v.id);
      await refresh();
      a.toast(tr('已保存脚本'));
    });
  const del = () =>
    a.confirm(
      tr('删除「{0}」？', name),
      tr('该脚本将从本机删除。'),
      async () => {
        await api.scriptDelete(id);
        choose();
        await refresh();
      },
      tr('删除'),
      true,
    );
  const run = async () => {
    if (!inFolder || !a.live[env] || !code.trim()) return;
    b(true);
    try {
      const v = await api.scriptRun(env, code);
      result(JSON.stringify(v?.result ?? tr('已执行'), null, 2).slice(0, 20000));
    } catch (e) {
      result(error(e));
    } finally {
      b(false);
    }
  };
  return (
    <div className="page">
      <Header title={tr('脚本')} count={items.length}>
        <Button icon={Plus} onClick={() => choose()}>
          {tr('新建脚本')}
        </Button>
      </Header>
      <div className="script-layout">
        <div className="script-list">
          {items.length ? (
            items.map((v: any) => (
              <button
                key={v.id}
                className={'nav ' + (id === v.id ? 'active' : '')}
                onClick={() => choose(v)}
              >
                <CodeXml size={15} />
                <span className="cut">{v.name}</span>
              </button>
            ))
          ) : (
            <span className="muted">{tr('暂无已保存的脚本')}</span>
          )}
        </div>
        <div className="script-form">
          <div className="row">
            <input
              className="fill"
              placeholder={tr('脚本名称')}
              value={name}
              onChange={(v) => n(v.target.value)}
            />
            <Icon icon={Trash2} title={tr('删除脚本')} disabled={!id} onClick={del} />
            <Button icon={Save} onClick={save}>
              {tr('保存')}
            </Button>
          </div>
          <textarea
            className="mono"
            placeholder={tr('在此输入 JavaScript。仅运行你信任的脚本。')}
            value={code}
            spellCheck={false}
            onChange={(ev) => c(ev.target.value)}
          />
          {output && (
            <div className="output">
              <pre>{output}</pre>
              <Icon icon={X} title={tr('收起')} onClick={() => result('')} />
            </div>
          )}
          <div className="row">
            <Select
              value={env}
              set={pick}
              items={[
                ['', tr('选择运行中的容器')],
                ...a.envs.filter((e: any) => a.live[e.id]).map((e: any) => [e.id, e.name]),
              ]}
            />
            <div className="fill" />
            <Button
              className="primary"
              onClick={run}
              icon={Play}
              busy={busy}
              disabled={!inFolder || !a.live[env] || !code.trim()}
            >
              {tr('在当前标签页执行')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
