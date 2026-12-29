import { tr } from '../shared/i18n';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Cable,
  Check,
  ChevronUp,
  Circle,
  EthernetPort,
  Info,
  Network,
  RotateCw,
  Shuffle,
  Wifi,
} from 'lucide-react';
import type { EnvRuntime, NodeInterfaces } from '../types';
import { Button, Dialog, Select, cmd, error } from './common';
import './node-route.css';

type Props = {
  mode: string;
  runtime?: EnvRuntime;
  nodeId: string;
  change: (next: string) => void;
  busy: boolean;
};

export function NodeRoute(props: Props) {
  const { mode, runtime, nodeId, busy } = props;
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const connected =
    runtime?.proxyNodeId === nodeId && runtime?.proxyMode === 'mihomo' ? runtime : undefined;
  const active = connected?.proxyInterface === mode && connected.boundInterface;
  const label =
    mode === 'auto'
      ? active
        ? tr('自动{0}', ' · ' + active)
        : tr('自动选择物理网卡')
      : mode
        ? tr('固定 · {0}', mode)
        : tr('跟随系统');
  const close = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="route-trigger"
        data-action="nodeRoute"
        data-mode={mode || 'system'}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen(true)}
      >
        <Network size={15} />
        <span>{tr('节点连接')}</span>
        <span className="route-mode">{label}</span>
        <ChevronUp size={13} />
      </button>
      {open && <NodeRouteDialog {...props} runtime={connected} close={close} />}
    </>
  );
}

function NodeRouteDialog({ mode, runtime, nodeId, change, close }: Props & { close: () => void }) {
  const [draft, setDraft] = useState(mode);
  const [items, setItems] = useState<NodeInterfaces['devices']>([]);
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refresh, readAgain] = useState(0);
  const [measuring, measure] = useState(false);
  const [result, setResult] = useState('');
  const pinned = !!draft && draft !== 'auto';
  const [fixed, setFixed] = useState(pinned ? mode : '');
  const current = items[0];
  const select = fixed || current?.name || '';
  const missing = !!select && !items.some((d) => d.name === select);
  const active = runtime?.boundInterface;
  const activeMode = runtime?.proxyInterface || '';
  const changed = draft !== mode;
  const eligible = !draft || (!pending && !!current && (!pinned || !missing));
  useEffect(() => {
    let alive = true;
    setPending(true);
    cmd('nodeInterfaces')
      .then((info: NodeInterfaces) => {
        if (alive) {
          setItems(info.devices);
          setFailed(false);
        }
      })
      .catch(() => {
        if (alive) {
          setItems([]);
          setFailed(true);
        }
      })
      .finally(() => {
        if (alive) setPending(false);
      });
    return () => {
      alive = false;
    };
  }, [refresh]);
  useEffect(() => {
    setResult('');
  }, [active, activeMode]);
  const test = async () => {
    measure(true);
    setResult('');
    try {
      const delay = await cmd('probeActiveNode', { id: runtime!.envId, nodeId });
      setResult(delay >= 0 ? delay + ' ms' : tr('连接失败'));
    } catch (e) {
      setResult(error(e));
    } finally {
      measure(false);
    }
  };
  const option = (
    value: string,
    key: string,
    Icon: typeof Network,
    title: string,
    sub: string,
    extra?: React.ReactNode,
  ) => {
    const selected = key === 'fixed' ? pinned : draft === value;
    return (
      <div className={'route-choice' + (selected ? ' route-picked' : '')} key={key}>
        <button
          type="button"
          aria-pressed={selected}
          data-route={key}
          onClick={() => setDraft(value)}
          disabled={key === 'fixed' && !select}
        >
          <Icon size={18} />
          <span className="fill">
            <strong>{title}</strong>
            <small>{sub}</small>
          </span>
          {key === 'auto' && (
            <span className="route-auto-device">
              {pending ? tr('读取中…') : current ? current.label + ' · ' + current.name : tr('暂无网络')}
            </span>
          )}
          <span className="route-check">
            {selected ? <Check size={13} strokeWidth={3} /> : <Circle size={17} />}
          </span>
        </button>
        {extra}
      </div>
    );
  };
  return createPortal(
    <div
      className="node-route-layer"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
    >
      <Dialog
        width={510}
        className="route-dialog"
        title={tr('节点连接')}
        sub={tr('只调整此容器如何连接所选的代理服务器')}
        close={close}
        footer={
          <>
            {runtime && (
              <button
                type="button"
                className="route-test"
                data-action="testRoute"
                disabled={measuring || !!(activeMode && !active)}
                title={tr('通过当前运行的节点访问 www.gstatic.com，测试 HTTPS 连接')}
                onClick={test}
              >
                {measuring ? <RotateCw className="spin" size={14} /> : <Activity size={15} />}
                {measuring ? tr('检测中…') : tr('检测当前节点')}
              </button>
            )}
            <small className="route-result fill cut" role="status" title={result}>
              {result}
            </small>
            <Button onClick={close}>{tr('取消')}</Button>
            <Button
              className="primary"
              data-action="useRoute"
              disabled={changed && !eligible}
              onClick={() => {
                change(draft);
                close();
              }}
            >
              {tr('确认选择')}
            </Button>
          </>
        }
      >
        <div className="route-options">
          {option('', 'system', Network, tr('跟随系统'), tr('沿用订阅和系统路由，可能经过 Clash TUN。'))}
          {option(
            'auto',
            'auto',
            Shuffle,
            tr('自动选择物理网卡'),
            tr('新建容器默认使用，随有线网络和 Wi-Fi 切换。'),
          )}
          {option(
            select,
            'fixed',
            items.find((x) => x.name === select)?.label === 'Wi-Fi' ? Wifi : EthernetPort,
            tr('固定网卡'),
            tr('网卡断开时暂停代理，恢复后自动重连。'),
            <Select
              aria-label={tr('固定网卡')}
              value={select}
              disabled={!items.length || pending}
              items={[
                ...(!select ? [['', tr('暂无可用网卡')]] : []),
                ...(missing
                  ? [{ value: select, label: tr('{0} · 已断开', select), disabled: true }]
                  : []),
                ...items.map((x) => [x.name, x.label + ' · ' + x.name]),
              ]}
              set={(v: string) => {
                setFixed(v);
                setDraft(v);
              }}
            />,
          )}
        </div>
        <div className="route-current">
          <Cable size={14} />
          <span className="fill cut">
            {failed
              ? tr('读取网卡失败，请重试')
              : !pending && !current
                ? tr('未找到可用的物理网卡')
                : runtime
                  ? tr(
                      '{0}，保存更改后生效',
                      active
                        ? tr('当前连接 · {0}', active)
                        : activeMode
                          ? tr('当前网卡不可用')
                          : tr('当前连接 · 跟随系统'),
                    )
                  : tr('保存容器后生效')}
          </span>
          <button
            className="route-scan"
            type="button"
            disabled={pending}
            onClick={() => readAgain((n) => n + 1)}
          >
            <RotateCw size={12} className={pending ? 'spin' : ''} />
            {tr('刷新网卡')}
          </button>
        </div>
        <div className="route-notice">
          <Info size={15} />
          <span>{tr('使用物理网卡时，节点服务商能看到本机公网 IP。网页仍通过所选代理访问。')}</span>
        </div>
      </Dialog>
    </div>,
    document.body,
  );
}
