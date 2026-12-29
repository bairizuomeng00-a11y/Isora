import { tr, appTitle, isEnglish, type UiLanguage } from '../shared/i18n';
import brand from '../shared/brand.json';
import { Flag } from './region-flag';
import { staticOptions, optionForPlace } from './region-options';
import { usePlaceSearch } from './region-service';
import { areaLabel, countryCount, locationCount, matchTerms, textKey } from '../shared/regions';
import { useState, useEffect, useMemo } from 'react';
import {
  FileUp,
  Plus,
  Pencil,
  Keyboard,
  Trash2,
  FileKey,
  FolderOpen,
  BookOpen,
  AppWindow,
  Layers,
} from 'lucide-react';
import {
  useApp,
  cmd,
  api,
  Button,
  Icon,
  Header,
  Row,
  Empty,
  Field,
  Dialog,
  Select,
  Switch,
  time,
  Theme,
  SearchBox,
  Tabs,
} from './common';
import { parseGoogleMapsUrl } from '../shared/google-maps';
export function About() {
  const a = useApp(),
    [release, set] = useState(''),
    [busy, b] = useState(false);
  const check = async () => {
    b(true);
    try {
      const r = await api.appCheckUpdate();
      set(tr('上游项目最新版本为 v{0}。此处只检查原版，不会覆盖{1}。', r.latestVersion, appTitle()));
    } catch (e) {
      a.fail(e);
    } finally {
      b(false);
    }
  };
  return (
    <div className="about-page">
      <div className="about-title row">
        <img width={65} height={65} src="./assets/mark.png" />
        <div>
          <h2>
            {appTitle()}
            {!isEnglish() && (
              <>
                {' '}
                <span lang="en">{brand.english}</span>
              </>
            )}
          </h2>
          <p>{tr('版本 {0}　·　macOS Apple Silicon', a.version)}</p>
        </div>
      </div>
      <div className="block">
        <Row
          icon={Layers}
          title={tr('内嵌浏览器')}
          sub={'Chromium ' + a.engine + ' · Electron ' + a.release}
        />
        <Row icon={BookOpen} title={tr('屿间许可')} sub="MITNC 1.0 · MIT + NO CLAUDE" />
        <Row
          icon={BookOpen}
          title={tr('离线地区资料')}
          sub="GeoNames · IP Geolocation by DB-IP · flag-icons"
        />
        <Row
          icon={BookOpen}
          title={tr('基于原项目 v0.0.5 二次开发')}
          sub={tr('原项目 © 2026 taills · MIT')}
        >
          <Button busy={busy} onClick={check}>
            {tr('检查上游更新')}
          </Button>
        </Row>
      </div>
      {release && <p className="note">{release}</p>}
      <p className="note">
        {tr(
          '独立安装版。原版 Chrome 配置和内嵌 Chromium 使用各自的网站数据。系统级证书信任适用于同一 Mac 用户下的其他应用。',
        )}
      </p>
      <Button icon={FolderOpen} onClick={() => cmd('licenses')}>
        {tr('查看许可与声明')}
      </Button>
    </div>
  );
}
function General() {
  const a = useApp(),
    cfg = a.config;
  const [home, h] = useState(cfg.homePage || ''),
    [log, l] = useState(cfg.logLevel || 'info');
  const save = () => {
    if (home.trim() && !/^https?:\/\/[^\s]+$/i.test(home.trim())) {
      a.toast(tr('请填写以 http 或 https 开头的网页地址'), true);
      return;
    }
    a.saveConfig({ homePage: home.trim(), logLevel: log }, tr('已保存默认设置'));
  };
  return (
    <div className="settings-pane">
      <h4>{tr('外观与浏览')}</h4>
      <div className="block">
        <Row title={tr('界面语言')} sub={tr('仅更改应用界面，不影响容器的网页语言。')}>
          <Select
            id="ui-language"
            value={cfg.uiLanguage ?? 'system'}
            aria-label={tr('界面语言')}
            set={(uiLanguage: UiLanguage) => a.saveConfig({ uiLanguage })}
          >
            <option value="system">{tr('跟随系统')}</option>
            <option value="zh-CN" lang="zh-CN">
              简体中文
            </option>
            <option value="en" lang="en">
              English
            </option>
          </Select>
        </Row>
        <Row title={tr('主题')} sub={tr('在浅色、跟随系统与深色之间切换')}>
          <Theme />
        </Row>
        {[
          [
            'previews',
            tr('显示容器预览'),
            tr('回到总览时显示最近网页的缩略图，仅存于本次运行的内存中。'),
          ],
          ['restoreTabs', tr('重新打开上次的标签页'), tr('保留网页地址。关闭此选项不会清除网站登录。')],
          [
            'history',
            tr('保存访问记录'),
            tr('每个容器保留最近 400 个网址的访问记录。关闭后不再统计新访问。'),
          ],
        ].map(([key, title, sub]) => (
          <Row key={key} title={title} sub={sub}>
            <Switch
              label={title}
              value={cfg[key] !== false}
              set={(v: boolean) => a.saveConfig({ [key]: v })}
            />
          </Row>
        ))}
        <Row title={tr('键盘快捷键')}>
          <Button icon={Keyboard} onClick={() => a.show('keys')}>
            {tr('查看')}
          </Button>
        </Row>
      </div>
      <h4>{tr('默认设置')}</h4>
      <div className="block pad edit-form">
        <Field
          label={tr('默认启动页')}
          hint={tr('容器自己的启动页优先。已启用标签页恢复时，优先打开上次的网页。')}
        >
          <input
            value={home}
            placeholder={tr('留空使用容器起始页')}
            onChange={(ev) => h(ev.target.value)}
          />
        </Field>
        <div className="row defaults-actions">
          <Field label={tr('日志级别')}>
            <Select items={['debug', 'info', 'warn', 'error'].map((v) => [v, v])} value={log} set={l} />
          </Field>
          <div className="fill" />
          <Button className="primary" onClick={save}>
            {tr('保存默认设置')}
          </Button>
        </div>
      </div>
    </div>
  );
}
function Kernel() {
  const a = useApp(),
    [path, p] = useState(a.config.chromePath || '');
  return (
    <div className="settings-pane">
      <h4>{tr('浏览器内核')}</h4>
      <div className="block">
        <Row
          icon={AppWindow}
          title={tr('内嵌 Chromium')}
          sub={tr('版本 {0} · 随应用安装，无需外部 Chrome', a.engine)}
        >
          <span className="tag good">{tr('默认')}</span>
        </Row>
        <div className="pad edit-form">
          <Field
            label={tr('兼容模式使用的 Chrome 路径')}
            hint={tr('只有主动选择兼容模式才会打开外部 Chrome。两种模式的数据分别保留。')}
          >
            <div className="row">
              <input value={path} className="fill" onChange={(ev) => p(ev.target.value)} />
              <Button
                icon={FolderOpen}
                onClick={() =>
                  a.guard(async () => {
                    const file = await cmd('pickChrome');
                    if (file) p(file);
                  })
                }
              >
                {tr('选择')}
              </Button>
              <Button
                onClick={() => a.saveConfig({ chromePath: path.trim() }, tr('已保存 Chrome 路径'))}
              >
                {tr('保存')}
              </Button>
            </div>
          </Field>
        </div>
      </div>
    </div>
  );
}
export function RuleEditor({ data: d }: any) {
  const a = useApp(),
    geo = d.keyName === 'geoRules',
    r = d.r;
  const [name, n] = useState(r?.name || ''),
    [lat, x] = useState(r?.latitude ?? ''),
    [lon, y] = useState(r?.longitude ?? ''),
    [url, u] = useState(''),
    [zone, z] = useState(r?.timezoneId || '');
  const save = async () => {
    if (!name.trim()) throw Error(tr('请填写名称'));
    if (geo && (lat === '' || lon === '' || Math.abs(+lat) > 90 || Math.abs(+lon) > 180))
      throw Error(tr('请输入有效的经纬度'));
    if (!geo) {
      try {
        Intl.DateTimeFormat('zh-CN', { timeZone: zone });
      } catch {
        throw Error(tr('时区 ID 无效'));
      }
    }
    const next = {
      name: name.trim(),
      id: r?.id || crypto.randomUUID(),
      ...(geo ? { latitude: +lat, longitude: +lon } : { timezoneId: zone }),
    };
    const list = a.config[d.keyName];
    await a.saveRules(d.keyName, r ? list.map((t: any) => (t.id === r.id ? next : t)) : [...list, next]);
    a.close();
  };
  return (
    <Dialog
      title={geo ? (r ? tr('编辑地区') : tr('添加地区')) : r ? tr('编辑时区') : tr('添加时区')}
      footer={
        <>
          <Button onClick={a.close}>{tr('取消')}</Button>
          <Button className="primary" onClick={() => a.guard(save)}>
            {tr('保存')}
          </Button>
        </>
      }
    >
      <div className="edit-form">
        <Field label={tr('显示名称')}>
          <input value={name} onChange={(e) => n(e.target.value)} />
        </Field>
        {geo ? (
          <>
            <div className="form-grid">
              <Field label={tr('纬度')}>
                <input type="number" step="any" value={lat} onChange={(e) => x(e.target.value)} />
              </Field>
              <Field label={tr('经度')}>
                <input type="number" step="any" value={lon} onChange={(e) => y(e.target.value)} />
              </Field>
            </div>
            <div className="row">
              <input
                placeholder={tr('Google 地图链接')}
                value={url}
                onChange={(e) => u(e.target.value)}
              />
              <Button
                onClick={() => {
                  const v = parseGoogleMapsUrl(url);
                  if (!v) {
                    a.toast(tr('链接中没有有效坐标'), true);
                    return;
                  }
                  x(v.latitude);
                  y(v.longitude);
                  if (!name && v.name) n(v.name);
                }}
              >
                {tr('解析链接')}
              </Button>
            </div>
          </>
        ) : (
          <Field label={tr('IANA 时区 ID')}>
            <input
              placeholder="Europe/Madrid"
              list="zones"
              value={zone}
              onChange={(e) => z(e.target.value)}
            />
            <datalist id="zones">
              {Intl.supportedValuesOf('timeZone').map((v) => (
                <option key={v}>{v}</option>
              ))}
            </datalist>
          </Field>
        )}
      </div>
    </Dialog>
  );
}
function Rules() {
  const a = useApp(),
    [k, choose] = useState('geoRules'),
    [query, search] = useState(''),
    [page, go] = useState(0);
  const geo = k === 'geoRules';
  const pageSize = 32;
  const places = usePlaceSearch(geo ? { query, page, size: pageSize } : null);
  const extra = useMemo(
    () => staticOptions(geo ? 'coordinates' : 'zone', a.config),
    [geo, a.config, a.locale],
  );
  const matching = extra.filter((item: any) =>
    matchTerms(item.key || textKey(item.label + ' ' + item.sub), query),
  );
  const items = [
    ...matching.slice(page * pageSize, (page + 1) * pageSize),
    ...(geo ? places.rows.map((p) => optionForPlace(p)) : []),
  ];
  const count = matching.length + (geo ? places.count : 0);
  const pages = Math.ceil(Math.max(matching.length, geo ? places.count : 0) / pageSize);
  const update = (value: string) => {
    go(0);
    search(value);
  };
  return (
    <div className="settings-pane location-settings">
      <div className="row region-settings-head">
        <Tabs
          value={k}
          set={(v: string) => {
            choose(v);
            update('');
          }}
          items={[
            ['geoRules', tr('地区坐标')],
            ['timezoneRules', tr('时区')],
          ]}
        />
        <div className="fill" />
        <Button icon={Plus} onClick={() => a.show('rule', { keyName: k })}>
          {geo ? tr('添加地区') : tr('添加时区')}
        </Button>
      </div>
      <div className="row region-settings-find">
        <SearchBox
          value={query}
          set={update}
          hint={geo ? tr('搜索城市、拼音或国家和地区代码') : tr('搜索时区、地区或 UTC 偏移')}
        />
        <span className="fill" />
        <small>
          {query
            ? tr('{0} 项结果', count.toLocaleString('en-US'))
            : geo
              ? tr('{0} 个国家和地区 · {1} 个地点', countryCount, locationCount.toLocaleString('en-US'))
              : tr('{0} 个时区', count)}
        </small>
        {pages > 1 && (
          <div className="region-pages">
            <button
              type="button"
              aria-label={tr('上一页')}
              disabled={!page}
              onClick={() => go(page - 1)}
            >
              ‹
            </button>
            <span>
              {page + 1} / {pages}
            </span>
            <button
              type="button"
              aria-label={tr('下一页')}
              disabled={page >= pages - 1}
              onClick={() => go(page + 1)}
            >
              ›
            </button>
          </div>
        )}
      </div>
      <div className="block region-settings-list">
        {items.map((item: any) => {
          const r = item.rule,
            p = item.place,
            userRule = r && !r.builtin;
          return (
            <Row
              title={
                <span className="setting-place-name">
                  <Flag cc={item.cc} />
                  {item.label}
                </span>
              }
              sub={
                p
                  ? [isEnglish() ? '' : p.english, areaLabel(p), p.timezone].filter(Boolean).join(' · ')
                  : item.sub
              }
              key={item.id}
            >
              {p ? (
                <small className="coords">
                  {p.latitude}, {p.longitude}
                </small>
              ) : !geo ? (
                <small>{item.badge}</small>
              ) : null}
              {userRule ? (
                <>
                  <Icon
                    icon={Pencil}
                    title={tr('编辑')}
                    onClick={() => a.show('rule', { keyName: k, r })}
                  />
                  <Icon
                    icon={Trash2}
                    title={tr('删除')}
                    onClick={() =>
                      a.confirm(
                        tr('删除「{0}」？', r.name),
                        tr('已创建的容器保留原有数据。'),
                        () =>
                          a.saveRules(
                            k,
                            a.config[k].filter((x: any) => x.id !== r.id),
                          ),
                        tr('删除'),
                        true,
                      )
                    }
                  />
                </>
              ) : (
                <span className="tag">{geo && r ? tr('原版预设') : tr('内置')}</span>
              )}
            </Row>
          );
        })}
        {!items.length && (
          <p className="note">
            {geo && places.loading
              ? tr('正在载入离线地址库…')
              : geo && places.error
                ? tr('离线地址库无法载入')
                : tr('没有匹配的结果')}
          </p>
        )}
      </div>
    </div>
  );
}
function Certs() {
  const a = useApp(),
    [list, set] = useState<any[]>([]),
    [busy, b] = useState(false);
  const refresh = () => api.certList().then(set);
  useEffect(() => {
    refresh();
  }, []);
  const add = async () => {
    b(true);
    try {
      const item = await api.certImport();
      if (item) {
        await refresh();
        a.toast(
          item.trustResult.success ? tr('已导入并信任证书') : tr('已导入，未能加入系统信任'),
          !item.trustResult.success,
        );
      }
    } catch (e) {
      a.fail(e);
    } finally {
      b(false);
    }
  };
  return (
    <div className="settings-pane">
      <div className="row">
        <h4 className="fill">{tr('受信任的根证书')}</h4>
        <Button icon={FileUp} onClick={add} busy={busy}>
          {tr('导入证书')}
        </Button>
      </div>
      <p className="note">
        {tr(
          '导入与移除会影响当前用户的 macOS 钥匙串。请核实证书来源和指纹，日常使用代理无需安装根证书。',
        )}
      </p>
      {list.length ? (
        <div className="block">
          {list.map((x: any) => (
            <Row
              key={x.id}
              title={x.name + ' · ' + time(x.addedAt)}
              sub={'SHA-256 ' + x.sha256Fingerprint}
            >
              <Icon
                title={tr('移除系统信任并删除')}
                icon={Trash2}
                onClick={() =>
                  a.confirm(
                    tr('移除「{0}」？', x.name),
                    tr('此操作也将移除钥匙串中的对应证书，可能影响其他应用。'),
                    async () => {
                      await api.certDelete(x.id);
                      await refresh();
                    },
                    tr('移除'),
                    true,
                  )
                }
              />
            </Row>
          ))}
        </div>
      ) : (
        <Empty icon={FileKey} title={tr('没有通过本应用导入的证书')} />
      )}
    </div>
  );
}
export function Settings() {
  const a = useApp(),
    type = a.section || 'general';
  return (
    <section className="page">
      <Header title={tr('设置')} />
      <div className="toolbar settings-nav">
        <div className="filters">
          {[
            ['general', tr('通用')],
            ['kernel', tr('浏览器')],
            ['rules', tr('地区与时区')],
            ['cert', tr('证书')],
            ['about', tr('关于')],
          ].map(([v, t]) => (
            <button key={v} className={type === v ? 'active' : ''} onClick={() => a.go('settings', v)}>
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="page-scroll" key={type}>
        {type === 'general' ? (
          <General />
        ) : type === 'kernel' ? (
          <Kernel />
        ) : type === 'rules' ? (
          <Rules />
        ) : type === 'cert' ? (
          <Certs />
        ) : (
          <About />
        )}
      </div>
    </section>
  );
}
