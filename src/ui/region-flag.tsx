import { tr } from '../shared/i18n';
import { Fragment, useState } from 'react';
import {
  flagCodes,
  cityLabel,
  areaLabel,
  flagAssetCode,
  countryLabel,
  hintSource,
  regionLabel,
  type Suggestion,
} from '../shared/regions';
import { Globe2, TriangleAlert, Pin } from 'lucide-react';

export function Flag({ cc }: { cc?: string }) {
  const [missing, set] = useState('');
  if (!cc || !/^[A-Z]{2}$/.test(cc))
    return <Globe2 size={16} className="region-globe" aria-hidden="true" />;
  const asset = flagAssetCode(cc);
  return (
    <span
      className="region-flag"
      data-flag={asset}
      data-region={cc}
      title={countryLabel(asset)}
      aria-hidden="true"
    >
      {asset === missing ? (
        <b>{asset}</b>
      ) : (
        <img
          alt=""
          draggable={false}
          src={'./assets/flags/' + asset.toLowerCase() + '.svg'}
          onError={() => set(asset)}
        />
      )}
    </span>
  );
}
export function FlagText({ text }: { text: string }) {
  const parts = text.split(/(\p{Regional_Indicator}{2}\ufe0f?)/gu);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((part, index) => {
        const code = flagCodes(part)[0];
        if (!code) return <Fragment key={index}>{part}</Fragment>;
        const next = parts[index + 1] || '';
        const cc =
          code === 'CN'
            ? /^\s*[台臺][湾灣]/.test(next)
              ? 'TW'
              : /^\s*香港/.test(next)
                ? 'HK'
                : /^\s*澳[门門]/.test(next)
                  ? 'MO'
                  : code
            : code;
        return <Flag key={index} cc={cc} />;
      })}
    </>
  );
}
export function NodeCity({ hint, type }: { hint?: Suggestion; type?: string }) {
  const place = hint?.places[0];
  if (!place) return type ? <small className="cut picker-type">{type.toUpperCase()}</small> : null;
  const needsReview = hint.kind === 'conflict' || hint.kind === 'multiple';
  const title = [
    regionLabel(place),
    areaLabel(place),
    place.timezone,
    hintSource(hint),
    needsReview ? tr('请核对目标地点') : '',
    type?.toUpperCase(),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <span className={'city-chip' + (type ? ' picker-type' : '')} title={title}>
      <Flag cc={place.cc} />
      <span className="cut">{cityLabel(place)}</span>
      {needsReview ? (
        <TriangleAlert className="city-check" aria-label={tr('待确认')} size={12} />
      ) : hint.source === 'custom' ? (
        <Pin className="city-pin" aria-label={tr('手动指定')} size={12} />
      ) : null}
    </span>
  );
}
export function flagTextOnly(text: string) {
  return text.replace(/\p{Regional_Indicator}{2}\ufe0f?/gu, (value) => {
    const cc = flagCodes(value)[0];
    return cc ? (flagAssetCode(cc) === 'CN' ? '🇨🇳 ' : '[' + cc + '] ') : '';
  });
}
