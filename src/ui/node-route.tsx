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
      ? '自动' + (active ? ' · ' + active : '选择物理网卡')
      : mode
        ? '固定 · ' + mode
        : '跟随系统';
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
        <span>节点连接</span>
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
      setResult(delay >= 0 ? delay + ' ms' : '连接失败');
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
              {pending ? '读取中…' : current ? current.label + ' · ' + current.name : '暂无网络'}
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
        title="节点连接"
        sub="只调整此容器如何连接所选的代理服务器"
        close={close}
        footer={
          <>
            {runtime && (
              <button
                type="button"
                className="route-test"
                data-action="testRoute"
                disabled={measuring || !!(activeMode && !active)}
                title="通过当前运行的节点访问 www.gstatic.com，测试 HTTPS 连接"
                onClick={test}
              >
                {measuring ? <RotateCw className="spin" size={14} /> : <Activity size={15} />}
                {measuring ? '检测中…' : '检测当前节点'}
              </button>
            )}
            <small className="route-result fill cut" role="status" title={result}>
              {result}
            </small>
            <Button onClick={close}>取消</Button>
            <Button
              className="primary"
              data-action="useRoute"
              disabled={changed && !eligible}
              onClick={() => {
                change(draft);
                close();
              }}
            >
              确认选择
            </Button>
          </>
        }
      >
        <div className="route-options">
          {option('', 'system', Network, '跟随系统', '沿用订阅和系统路由，可能经过 Clash TUN。')}
          {option(
            'auto',
            'auto',
            Shuffle,
            '自动选择物理网卡',
            '新建容器默认使用，随有线网络和 Wi-Fi 切换。',
          )}
          {option(
            select,
            'fixed',
            items.find((x) => x.name === select)?.label === 'Wi-Fi' ? Wifi : EthernetPort,
            '固定网卡',
            '网卡断开时暂停代理，恢复后自动重连。',
            <Select
              aria-label="固定网卡"
              value={select}
              disabled={!items.length || pending}
              items={[
                ...(!select ? [['', '暂无可用网卡']] : []),
                ...(missing ? [{ value: select, label: select + ' · 已断开', disabled: true }] : []),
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
              ? '读取网卡失败，请重试'
              : !pending && !current
                ? '未找到可用的物理网卡'
                : runtime
                  ? (active
                      ? '当前连接 · ' + active
                      : activeMode
                        ? '当前网卡不可用'
                        : '当前连接 · 跟随系统') + '，保存更改后生效'
                  : '保存容器后生效'}
          </span>
          <button
            className="route-scan"
            type="button"
            disabled={pending}
            onClick={() => readAgain((n) => n + 1)}
          >
            <RotateCw size={12} className={pending ? 'spin' : ''} />
            刷新网卡
          </button>
        </div>
        <div className="route-notice">
          <Info size={15} />
          <span>使用物理网卡时，节点服务商能看到本机公网 IP。网页仍通过所选代理访问。</span>
        </div>
      </Dialog>
    </div>,
    document.body,
  );
}
