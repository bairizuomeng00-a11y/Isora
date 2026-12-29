import { tr, appTitle } from '../shared/i18n';
import { useState } from 'react';
import { Network, Route, Download, RefreshCw, CircleArrowUp } from 'lucide-react';
import { api, useApp, Button, Dialog, Field, Row, time } from './common';
import { githubProxy } from '../shared/github';
import { newer } from '../shared/core-update';

export function CoreDialog() {
  const a = useApp(),
    info = a.coreUpdate || {};
  const [ua, setUa] = useState(a.config.subscriptionUserAgent || '');
  const busy = a.installing;
  const using = Object.values(a.live).some((r: any) => r.running && r.proxyMode === 'mihomo');
  const check = () =>
    a.guard(async () => {
      const r = await api.mihomoCheckUpdate();
      if (a.core?.version === r.version) a.toast(tr('已是最新稳定版'));
      else a.toast(tr('最新稳定版为 {0}', r.version));
    });
  const install = () =>
    a.guard(async () => {
      a.setInstalling(true);
      try {
        const release = await api.mihomoCheckUpdate();
        if (a.core?.version && !newer(release.version, a.core.version)) {
          a.toast(tr('当前版本无需更新'));
          return;
        }
        await api.mihomoDownload(release.downloadUrl);
        await a.readCore();
        a.toast(tr('Mihomo 已安装。重启使用订阅代理的容器后生效。'));
      } finally {
        a.setInstalling(false);
      }
    });
  const remove = () =>
    a.confirm(
      tr('卸载{0}的 Mihomo？', appTitle()),
      tr('保留订阅和容器配置。使用订阅的容器需重新安装内核后才能启动。其他应用不受影响。'),
      async () => {
        await api.mihomoUninstall();
        await a.readCore();
        a.toast(tr('已卸载内核，订阅配置已保留'));
      },
      tr('卸载'),
      true,
    );
  const status = info.checking
    ? tr('正在检查更新…')
    : info.failed
      ? info.retrySoon
        ? tr('代理连接中断，1 分钟后重试')
        : tr('检查失败，将于 6 小时后重试')
      : info.version
        ? tr('上次检查 · {0}', time(info.checkedAt))
        : tr('尚未检查');
  return (
    <Dialog title={tr('Mihomo 与订阅设置')} width={520} busy={busy}>
      <div className="core-editor">
        <div className="block">
          <Row
            icon={Network}
            title={'Mihomo ' + (a.core?.version || (a.core?.installed ? tr('版本未知') : tr('未安装')))}
            sub={
              a.core?.dir ? (
                <span className="core-path" title={a.core.dir}>
                  {a.core.dir.replace(/^\/Users\/[^/]+\//, '~/')}
                </span>
              ) : undefined
            }
          >
            {a.core?.installed && (
              <Button
                className="red"
                onClick={remove}
                disabled={busy || using}
                title={using ? tr('先停止使用订阅代理的容器') : tr('卸载内核')}
              >
                {tr('卸载')}
              </Button>
            )}
          </Row>
          <Row
            icon={CircleArrowUp}
            title={
              info.version
                ? (info.failed ? tr('上次查询 ') : tr('最新稳定版 ')) + info.version
                : tr('稳定版更新')
            }
            sub={status}
          >
            <Button
              busy={info.checking}
              icon={RefreshCw}
              data-action="checkCore"
              disabled={busy}
              onClick={check}
            >
              {tr('检查更新')}
            </Button>
            {(!a.core?.version || a.hasUpdate || busy) && (
              <Button
                icon={Download}
                className="primary"
                data-action="installCore"
                onClick={install}
                disabled={info.checking}
                busy={busy}
              >
                {busy ? a.dl + '%' : a.core?.installed ? tr('更新') : tr('下载安装')}
              </Button>
            )}
          </Row>
          <Row icon={Route} title={tr('GitHub 代理')} sub={tr('版本检查、内核下载和 GitHub 托管的订阅')}>
            <span className="github-route" title={tr('仅使用本机代理，代理不可用时不会直连')}>
              {githubProxy}
            </span>
          </Row>
        </div>
        <p className="note">
          {tr(
            '每次启动应用时检查一次，持续运行期间每 3 天自动检查。有新版时在左下角提醒你，确认后才会下载。已打开的容器会在重启后使用新内核。',
          )}
        </p>
        <Field label={tr('订阅请求 User-Agent')}>
          <div className="row">
            <input
              className="fill"
              value={ua}
              onChange={(ev) => setUa(ev.target.value)}
              placeholder="clash-verge/v2.5.1"
            />
            <Button
              disabled={busy}
              onClick={() =>
                a.saveConfig(
                  { subscriptionUserAgent: ua.trim() || 'clash-verge/v2.5.1' },
                  tr('已保存订阅请求设置'),
                )
              }
            >
              {tr('保存')}
            </Button>
          </div>
        </Field>
      </div>
    </Dialog>
  );
}
