"""Create the offline region index. Normal builds use the checked-in snapshot.

    python3 -B tools/regions.py .test/region-data

Input: GeoNames cities1000.zip, admin1CodesASCII.txt and countryInfo.txt,
alternate names (aliases/{TW,HK,MO,JP,KR,CN,SG,US,CA}.zip), and flag-icons 7.10.0
(flags.tgz). Never consults application data.
"""
from pathlib import Path
import sys, io, base64, gzip, hashlib, json, re, subprocess, tarfile, zipfile
import xml.etree.ElementTree as XML

root = Path(__file__).resolve().parents[1]
data = root / 'src/data'
data.mkdir(exist_ok=True)
source = Path(sys.argv[1]).resolve()
flags = root / 'assets/flags'
flags.mkdir(exist_ok=True)
notices = root / 'notices'
def verify_flags():
    integrity = 'U/L79AtPhg4xHqHJT/wdqk/IZ946opcWxmEjH1c6qLuDxKy5ki8MUp13aR0Ue9rRe/t4sqR+wcnzdTrPftJmJg=='
    assert base64.b64encode(hashlib.sha512((source/'flags.tgz').read_bytes()).digest()).decode() == integrity
    with tarfile.open(source/'flags.tgz') as archive:
        for member in archive:
            if member.name == 'package/LICENSE':
                (notices/'flag-icons-LICENSE.txt').write_bytes(archive.extractfile(member).read())
                continue
            if not re.fullmatch('package/flags/4x3/[a-z]{2}[.]svg', member.name): continue
            content = archive.extractfile(member).read()
            doc = XML.fromstring(content)
            for elem in doc.iter():
                assert elem.tag.split('}')[-1] not in ('script','foreignObject','image','iframe')
                for key,value in elem.attrib.items():
                    assert not key.lower().startswith('on')
                    if key.endswith('href'): assert value.startswith('#')
                    assert not re.search(r'url\(\s*[^#\s]',value)
            (flags / Path(member.name).name).write_bytes(content)

verify_flags()
# Use the CN flag for TW in all outputs, including compatibility resource paths.
(flags/'tw.svg').write_bytes((flags/'cn.svg').read_bytes())

# Curated endonyms, alternative translations and common city / airport abbreviations.
# The coordinates and IANA identifiers always come from the corresponding GeoNames record.
special = {
    1668341:'台北 臺北 Taipei TPE TSA', 12908892:'新北 新北市', 1668399:'台中 臺中 RMQ', 1673820:'高雄 KHH',
    1678008:'金城 金门 金門',6696918:'桃园 桃園 桃園市 桃园市',1675151:'新竹 新竹市',
    1678228:'基隆 基隆市',1993459:'彰化 彰化市',1679136:'彰化 彰化市',1678836:'嘉义 嘉義市',
    1674504:'花莲 花蓮市 HUN',1674199:'宜兰 宜蘭',1668295:'台东 臺東 TTT',1670909:'八德 八德区',
    1668353:'新营 新營區',1679047:'潮州 潮州镇',1672228:'马公 澎湖 MZG',1673816:'凤山 鳳山',
    1668355:'台南 臺南 TNN', 1819729:'香港 HongKong HKG', 1821274:'澳门 澳門 Macao MFM',
    1796236:'上海 SHA PVG', 1816670:'北京 PEK PKX', 1850147:'东京 東京 NRT HND TYO',
    1848354:'横滨 横浜 橫濱',1856057:'名古屋 NGO',2128295:'札幌 CTS',1859171:'神户 神戶 UKB',
    1857910:'京都 京都市',1862415:'广岛 廣島 HIJ',2111149:'仙台 SDJ',1856035:'那霸 那覇 OKA',
    1894616:'冲绳 沖繩 沖縄',1853909:'大阪 KIX OSA',1863967:'福冈 FUK',1835848:'首尔 首爾 汉城 漢城 ICN GMP SEL',1838524:'釜山 PUS',
    1880252:'新加坡 狮城 獅城 SIN', 1609350:'曼谷 BKK', 1642911:'雅加达 雅加達 CGK',
    1735161:'吉隆坡 KUL',1701668:'马尼拉 MNL',1581130:'河内 HAN',1566083:'胡志明市 西贡 SGN',
    1275339:'孟买 Bombay BOM',1261481:'新德里 DEL',1277333:'班加罗尔 Bangalore BLR',
    292223:'迪拜 杜拜 DXB', 108410:'利雅得 RUH',
    5368361:'洛杉矶 洛城 LA LAX', 5128581:'纽约 纽约市 NewYork NYC JFK LGA',
    4887398:'芝加哥 CHI ORD', 5809844:'西雅图 SEA',5391959:'旧金山 三藩市 旧金山市 SFO SF',
    5392171:'圣何塞 圣荷西 圣约瑟 圣何西 SanJosé SJC 硅谷 矽谷 SiliconValley',
    5393015:'圣克拉拉 圣克拉腊 圣塔克拉拉 SantaClara',
    5096699:'克利夫顿 克利夫登', 4744870:'阿什本 阿什伯恩 艾许本 Ashburn',
    5308655:'凤凰城 菲尼克斯 PHX', 5350734:'弗里蒙特 弗雷蒙特 费利蒙 弗里蒙',
    4393217:'堪萨斯城 堪萨斯市 MCI', 4273837:'堪萨斯城',4684888:'达拉斯 达拉斯市 DFW',
    4890925:'埃尔克格罗夫村 埃尔克格罗夫 ElkGroveVillage',4460243:'夏洛特 夏洛特市 CLT',
    4478334:'马修斯 马修', 5799625:'肯特', 4164138:'迈阿密 MIA',5780993:'盐湖城 SLC',
    4771401:'马纳萨斯 马纳萨斯市', 4671654:'奥斯汀 奥斯丁 AUS',5714964:'博德曼 保德曼 波德曼',
    5147784:'博德曼 保德曼 波德曼',5104504:'锡考克斯 锡考科斯 塞考克斯',
    5506956:'拉斯维加斯 拉斯维加斯市 赌城 LAS', 5779206:'奥格登',5345860:'埃尔塞贡多',
    5010636:'绍斯菲尔德 南菲尔德 索斯菲尔德',4140963:'华盛顿 华盛顿特区 WashingtonDC IAD DCA',
    4180439:'亚特兰大 ATL',4699066:'休斯敦 休斯顿 IAH',4930956:'波士顿 BOS',5419384:'丹佛 DEN',
    5746545:'波特兰 PDX',5101798:'纽瓦克 EWR',5110629:'布法罗 水牛城 BUF',5856195:'檀香山 火奴鲁鲁 HNL',
    5391811:'圣迭戈 圣地亚哥',5380748:'帕洛阿尔托 帕罗奥多',5375480:'山景城',5400075:'桑尼维尔',
    2643743:'伦敦 LHR LON',2643123:'曼彻斯特',2988507:'巴黎 CDG PAR',2950159:'柏林 BER',
    2925533:'法兰克福 Frankfurt FRA',2867714:'慕尼黑 MUC',2759794:'阿姆斯特丹 AMS',2964574:'都柏林 DUB',
    524901:'莫斯科 MOW SVO',2147714:'悉尼 雪梨 SYD',2158177:'墨尔本 MEL',2063523:'珀斯 PER',
    2174003:'布里斯班 BNE',6167865:'多伦多 YYZ',6173331:'温哥华 YVR',6077243:'蒙特利尔 YUL',
    5139568:'斯塔滕岛 史泰登岛',4672059:'巴尔奇斯普林斯 巴尔奇斯普林斯市',
    4781530:'里斯顿 雷斯顿',6325494:'魁北克市 魁北克 QuebecCity YQB',5913490:'卡尔加里 卡加利 YYC',
    4509177:'哥伦布 哥伦布市 CMH',5808079:'雷德蒙德 雷德蒙',6183235:'温尼伯 YWG',
    3448439:'圣保罗 GRU',3530597:'墨西哥城 MEX',3169070:'罗马 FCO',3117735:'马德里 MAD',
    2267057:'里斯本 LIS',2800866:'布鲁塞尔 BRU',2673730:'斯德哥尔摩 ARN',745044:'伊斯坦布尔 IST',
    2193733:'奥克兰 AKL',993800:'约翰内斯堡 JNB',3369157:'开普敦 CPT',
}
alternate = {'CN':'大陆 中国大陆 内地 PRC', 'TW':'台灣 臺灣 中華民國 Taiwan 台岛',
    'MO':'澳門 Macao Macau', 'HK':'中國香港 中国香港 HongKong', 'US':'美國 美利坚 美国 USA America UnitedStates',
    'GB':'英国 英國 大不列颠 UK Britain UnitedKingdom', 'JP':'日本 Japan', 'KR':'韩国 韓国 韓國 南韩 南韓 Korea SouthKorea',
    'SG':'新加坡 狮城 獅城 Singapore', 'ID':'印尼', 'MY':'大马 馬來西亞 马来',
    'AU':'澳洲 澳大利亞', 'AE':'阿联酋 阿拉伯联合酋长国 UAE', 'RU':'俄国 俄羅斯 Russia',
    'VN':'越南 Vietnam', 'DE':'德国 德國', 'FR':'法国 法國', 'NL':'荷兰 荷蘭', 'TR':'土耳其 Turkey'}
us = dict(item.split('=') for item in """
AL=阿拉巴马 AK=阿拉斯加 AZ=亚利桑那 AR=阿肯色 CA=加利福尼亚 CO=科罗拉多 CT=康涅狄格 DE=特拉华 DC=哥伦比亚特区
FL=佛罗里达 GA=佐治亚 HI=夏威夷 ID=爱达荷 IL=伊利诺伊 IN=印第安纳 IA=艾奥瓦 KS=堪萨斯 KY=肯塔基
LA=路易斯安那 ME=缅因 MD=马里兰 MA=马萨诸塞 MI=密歇根 MN=明尼苏达 MS=密西西比 MO=密苏里 MT=蒙大拿
NE=内布拉斯加 NV=内华达 NH=新罕布什尔 NJ=新泽西 NM=新墨西哥 NY=纽约 NC=北卡罗来纳 ND=北达科他
OH=俄亥俄 OK=俄克拉何马 OR=俄勒冈 PA=宾夕法尼亚 RI=罗得岛 SC=南卡罗来纳 SD=南达科他 TN=田纳西 TX=得克萨斯 UT=犹他
VT=佛蒙特 VA=弗吉尼亚 WA=华盛顿 WV=西弗吉尼亚 WI=威斯康星 WY=怀俄明
""".split())
# The compact catalog does not carry postal addresses, node names or any IP addresses.
country_info={row[0]:row for row in (line.split('\t') for line in
        (source/'countryInfo.txt').read_text().splitlines() if line and not line.startswith('#'))}
areas = {}
for line in (source/'admin1CodesASCII.txt').read_text().splitlines():
    key,display,ascii_name,_ = line.split('\t')[:4]
    if key.startswith('US.') and key[3:] in us:
        display = us[key[3:]] + ('州' if key[3:]!='DC' else '')
    areas[key] = [display,ascii_name]

# Prefer modern Chinese names explicitly tagged by language over historic names
# and names from other languages written in Han characters.
named = {}
for cc in 'TW HK MO JP KR CN SG US CA'.split():
    with zipfile.ZipFile(source/'aliases'/(cc+'.zip')) as archive:
        with io.TextIOWrapper(archive.open(cc+'.txt'),encoding='utf-8') as stream:
            for line in stream:
                if '\tzh' not in line: continue
                cols=line.rstrip('\n').split('\t')
                if len(cols)<8 or cols[7]=='1' or cols[6]=='1': continue
                lang,word=cols[2],cols[3]
                if lang not in ('zh','zh-CN','zh-Hans','zh-Hant','zh-HK','zh-TW','zh-SG'): continue
                if not re.fullmatch(r'[\u3400-\u9fff·]{2,35}',word): continue
                weight=(4 if cols[4]=='1' else 0)+(3 if lang in ('zh-Hans','zh-CN') else 2 if lang=='zh' else 1)
                named.setdefault(int(cols[1]),[]).append((weight,word))
for ident,items in named.items(): named[ident]=list(dict.fromkeys(k for _,k in sorted(items,reverse=True)))
cities = []
territories = set()
zones = set()
strings = set()
regex = re.compile(r'[\u3400-\u9fff·]{2,35}')
with zipfile.ZipFile(source/'cities1000.zip') as archive:
    with io.TextIOWrapper(archive.open('cities1000.txt'),encoding='utf-8') as stream:
        for line in stream:
            row = line.rstrip('\r\n').split('\t')
            ident,code,region,zone = int(row[0]),row[8],row[10],row[17]
            english = row[2] or row[1]
            if not re.fullmatch('[A-Z]{2}',code) or not zone: continue
            nn = named.get(ident,[])+[a for a in row[3].split(',') if regex.fullmatch(a)]
            curated = special.get(ident,'').split()
            if code=='US' and english=='Monticello': curated=['蒙蒂塞洛','蒙提塞洛']
            if code=='US' and english=='Kent': curated=['肯特']
            main = curated[0] if curated else next((name for name in nn if '·' not in name),'')
            # Keep Chinese aliases and the original local spelling for exact name lookups.
            aliases = curated[1:] + nn[:7] + ([row[1]] if row[1]!=english else [])
            if main: strings.add(main)
            priority = 3 if ident in special else 2 if row[7]=='PPLC' else 1 if row[7]=='PPLA' else 0
            cities.append((priority,int(row[14] or 0),ident,code,region,english,main,aliases,
                           float(row[4]),float(row[5]),zone))
            territories.add(code)
            zones.add(zone)
print('Read',len(cities),'locations and',len(territories),'territories',flush=True)
def node(expr,values):
    return json.loads(subprocess.check_output(['node','-e',expr],input=json.dumps(values),text=True))
labels = node("""
const codes=JSON.parse(require('node:fs').readFileSync(0,'utf8'))
const zh=new Intl.DisplayNames('zh-CN',{type:'region',style:'short'});
const en=new Intl.DisplayNames('en',{type:'region'});
const lang={SG:'en',HK:'zh',MO:'zh',TW:'zh',US:'en',GB:'en',BR:'pt',MY:'ms',ID:'id',IN:'en',
  KR:'ko',JP:'ja',CA:'en',CH:'de',BE:'nl',AU:'en',ZA:'en',MX:'es',IL:'he',PH:'en',UA:'uk',AE:'ar'};
const rows=codes.map(cc=>[cc,[({CN:'中国',TW:'台湾',HK:'香港',MO:'澳门',US:'美国',GB:'英国'})[cc]||zh.of(cc),en.of(cc),
  (lang[cc]||new Intl.Locale('und-'+cc).maximize().language||'en')+'-'+cc]]);
console.log(JSON.stringify(Object.fromEntries(rows)));
""",sorted(territories))
strings.update(fields[0] for fields in labels.values())
names=sorted(strings)
cache=source/'translations.json'
mapping = json.loads(cache.read_text()) if cache.is_file() else {}
missing = [s for s in names if s not in mapping]
if missing:
    result = subprocess.check_output(['/usr/bin/swift','-module-cache-path',str(source/'swift-cache'),
        str(root/'tools/region-names.swift')],input='\n'.join(missing)+'\n',text=True)
    for name,line in zip(missing,result.splitlines()):
        zh,hant,pinyin = line.split('\t')
        words = re.findall('[a-z]+',pinyin)
        mapping[name]=[zh,hant,''.join(words),''.join(s[0] for s in words)]
    cache.write_text(json.dumps(mapping,ensure_ascii=False))
assert all(name in mapping for name in names)

def group(values):
    return ' '.join(dict.fromkeys(k for k in values if k))
countries = {}
for cc,(zh,en,locale) in labels.items():
    assert (flags/(cc.lower()+'.svg')).is_file(),cc
    words=mapping[zh][1:3]+[country_info.get(cc,['',''])[1]]+alternate.get(cc,'').split()
    countries[cc]=[zh,en,locale,group(words),0]
favorites = [1796236,1816670,1819729,1668341,1821274,1850147,1835848,1880252,5368361,5128581,4887398,
    5392171,5809844,5391959,2643743,2988507,2950159,2925533,524901,2147714,6173331,6167865,1609350,1735161,
    1642911,1853909,2759794,292223,3448439]
rank = {v:i for i,v in enumerate(favorites)}
cities.sort(key=lambda row:(rank.get(row[2],1000),-row[0],-row[1],row[2]))
records=[]
zones_set={}
for priority,pop,ident,cc,region,english,main,aliases,lat,lon,timezone in cities:
    if not countries[cc][4]: countries[cc][4]=ident
    zh,hant,pinyin,initials=mapping.get(main,['']*4)
    if ident in special:
        # A few established names, e.g. Osaka, must not be simplified a second time.
        if zh!=main: aliases.append(zh)
        zh=main
    words=[key for key in [hant,pinyin]+aliases if key!=zh and key!=english]
    if priority>1 or pop>600000: words.append(initials)
    if priority==3 or pop>1000000: words.append(timezone.split('/')[-1] if timezone.split('/')[-1].replace('_',' ').lower()==english.lower() else '')
    records.append([ident,cc,region,english,zh,group(words),lat,lon,timezone])
    zones_set.setdefault(timezone, [cc,zh or english,english])
# Sensible regional defaults for country-only suggestions. These are representative cities only.
for cc,ident in {'JP':1850147,'TW':1668341,'DE':2950159,'GB':2643743,'MY':1735161,'TH':1609350,
        'US':5128581,'CN':1796236,'FR':2988507,'NL':2759794,'CA':6167865,'BR':3448439,'KR':1835848,
        'ID':1642911,'AU':2147714,'AE':292223}.items():
    countries[cc][4]=ident
assert not (set(special) - {r[0] for r in records}), 'Review retired GeoNames IDs'
city_codes={token:ident for ident,ali in special.items() for token in ali.split()[1:]
            if re.fullmatch('[A-Z]{2,3}',token)}
compact=lambda value:json.dumps(value,ensure_ascii=False,separators=(',',':'))
(data/'region-meta.json').write_text(compact({'countries':countries,'zones':zones_set,
        'count':len(cities),'favorites':favorites,'cityCodes':city_codes})+'\n')
catalog=compact([areas,records]).encode('utf-8')
(data/'cities.json.gz').write_bytes(gzip.compress(catalog,compresslevel=9,mtime=0))
print('Saved',len(records),'records,',len(zones),'zones and',len(strings),'Chinese names')
