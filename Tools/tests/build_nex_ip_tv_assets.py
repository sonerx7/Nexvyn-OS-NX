"""Rebuild app metadata and translations; preserve the selected generated artwork."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / 'Store/Apps/media/nex-ip-tv'
SRC = ROOT / 'source'
LANGS = ['en', 'tr', 'de', 'es', 'fr', 'ja', 'ko', 'zh']
TEXT = {
'setupTitle':['Make TV yours.','Televizyonun sana göre.','Dein Fernsehen.','Tu televisión, a tu manera.','La télé à votre façon.','自分だけのテレビを。','내 취향의 텔레비전.','打造你的电视。'],
'setupIntro':['Pick a country for free public channels, or connect your own IPTV source.','Ücretsiz açık kanallar için ülke seç veya kendi IPTV kaynağını bağla.','Wähle ein Land für frei verfügbare Sender oder verbinde deine IPTV-Quelle.','Elige un país para ver canales públicos gratis o conecta tu fuente IPTV.','Choisissez un pays pour les chaînes publiques gratuites ou connectez votre source IPTV.','国を選んで無料の公開チャンネルを表示するか、ご自身のIPTVソースを接続してください。','국가를 선택해 무료 공개 채널을 보거나 내 IPTV 소스를 연결하세요.','选择国家或地区观看免费公开频道，或连接自己的 IPTV 来源。'],
'countries':['Browse by country','Ülkelere göz at','Nach Land suchen','Explorar por país','Parcourir par pays','国から探す','국가별 탐색','按国家或地区浏览'],
'featuredCountries':['Featured','Öne çıkan','Auswahl','Destacados','Sélection','おすすめ','추천','精选'],
'europe':['Europe','Avrupa','Europa','Europa','Europe','ヨーロッパ','유럽','欧洲'],
'americas':['Americas','Amerika','Amerika','América','Amériques','アメリカ','미주','美洲'],
'asiaPacific':['Asia-Pacific','Asya-Pasifik','Asien-Pazifik','Asia-Pacífico','Asie-Pacifique','アジア太平洋','아시아·태평양','亚太'],
'moreRegions':['Other','Diğer','Weitere','Otros','Autres','その他','기타','其他'],
'ownSource':['Use your own IPTV','Kendi IPTV kaynağın','Dein eigener IPTV-Zugang','Usa tu propio IPTV','Votre propre IPTV','自分のIPTVを使う','내 IPTV 사용','使用自己的 IPTV'],
'ownHint':['Connect with Xtream Codes, paste an M3U link or import a playlist file.','Xtream Codes ile bağlan, M3U bağlantısı yapıştır veya liste dosyası ekle.','Mit Xtream Codes verbinden, M3U-Link einfügen oder Listendatei importieren.','Conecta con Xtream Codes, pega un enlace M3U o importa un archivo.','Connectez Xtream Codes, collez un lien M3U ou importez un fichier.','Xtream Codesで接続するか、M3Uリンクを貼り付けるか、リストファイルを読み込めます。','Xtream Codes로 연결하거나 M3U 링크를 붙여넣거나 목록 파일을 가져오세요.','使用 Xtream Codes 连接，粘贴 M3U 链接，或导入列表文件。'],
'later':['Set up later','Daha sonra','Später einrichten','Configurar más tarde','Configurer plus tard','あとで設定','나중에 설정','稍后设置'],
'recent':['Recently watched','Son izlenenler','Zuletzt gesehen','Vistos recientemente','Vus récemment','最近視聴した番組','최근 시청','最近观看'],
'noRecent':['Watched channels will appear here.','İzlediğin kanallar burada görünür.','Gesehene Sender erscheinen hier.','Los canales que veas aparecerán aquí.','Les chaînes regardées s’afficheront ici.','視聴したチャンネルがここに表示されます。','시청한 채널이 여기에 표시됩니다.','看过的频道将显示在这里。'],
'ready':['Ready','Hazır','Bereit','Listo','Prêt','準備完了','준비 완료','就绪'],
'loading':['Loading…','Yükleniyor…','Wird geladen…','Cargando…','Chargement…','読み込み中…','불러오는 중…','加载中…'],
'opening':['Opening stream…','Yayın açılıyor…','Stream wird geöffnet…','Abriendo emisión…','Ouverture du flux…','ストリームを開いています…','스트림 여는 중…','正在打开流…'],
'welcome':['Your television, your sources','Televizyonun, senin kaynakların','Dein Fernsehen, deine Quellen','Tu televisión, tus fuentes','Votre télévision, vos sources','自分のソースでテレビを楽しむ','내 소스로 즐기는 TV','你的电视，你的来源'],
'intro':['Add a playlist or your provider account. Try the free HLS demo or public channel lists.','Oynatma listeni veya sağlayıcı hesabını ekle. Ücretsiz HLS örneğini ya da herkese açık kanal listelerini dene.','Füge eine Liste oder dein Anbieterkonto hinzu. Probiere die kostenlose HLS-Demo oder öffentliche Senderlisten.','Añade una lista o tu cuenta del proveedor. Prueba la demo HLS gratuita o las listas públicas.','Ajoutez une liste ou votre compte fournisseur. Essayez la démo HLS gratuite ou les chaînes publiques.','プレイリストやプロバイダーのアカウントを追加できます。無料のHLSデモや公開チャンネルを試せます。','재생 목록이나 서비스 계정을 추가하세요. 무료 HLS 데모 또는 공개 채널을 이용해 보세요.','添加播放列表或服务商账户。试用免费 HLS 演示或公开频道列表。'],
'add':['Add source','Kaynak ekle','Quelle hinzufügen','Añadir fuente','Ajouter une source','ソースを追加','소스 추가','添加来源'],
'sample':['Free HLS demo','Ücretsiz HLS örneği','Kostenlose HLS-Demo','Demo HLS gratuita','Démo HLS gratuite','無料HLSデモ','무료 HLS 데모','免费 HLS 演示'],
'publicTR':['Türkiye · public channels','Türkiye · açık kanallar','Türkei · öffentliche Sender','Turquía · canales públicos','Turquie · chaînes publiques','トルコの公開チャンネル','튀르키예 공개 채널','土耳其公开频道'],
'publicNews':['World news · public channels','Dünya haberleri · açık kanallar','Weltnachrichten · öffentliche Sender','Noticias · canales públicos','Actualités · chaînes publiques','世界の公開ニュース','세계 공개 뉴스','全球公开新闻'],
'sources':['My sources','Kaynaklarım','Meine Quellen','Mis fuentes','Mes sources','マイソース','내 소스','我的来源'],
'noSources':['No saved sources yet.','Henüz kayıtlı kaynak yok.','Noch keine Quellen gespeichert.','No hay fuentes guardadas.','Aucune source enregistrée.','保存済みソースはありません。','저장된 소스가 없습니다.','暂无已保存的来源。'],
'remove':['Remove','Kaldır','Entfernen','Eliminar','Supprimer','削除','삭제','移除'],
'm3u':['M3U / M3U8']*8,
'xtream':['Xtream Codes']*8,
'direct':['Stream URL','Yayın bağlantısı','Stream-URL','URL de emisión','URL du flux','ストリームURL','스트림 URL','流地址'],
'name':['Name','Ad','Name','Nombre','Nom','名前','이름','名称'],
'sourceName':['My playlist','Listem','Meine Liste','Mi lista','Ma liste','マイリスト','내 목록','我的列表'],
'server':['Server (including port, if needed)','Sunucu (gerekirse port dahil)','Server (ggf. mit Port)','Servidor (con puerto si hace falta)','Serveur (avec port si nécessaire)','サーバー（必要ならポートも入力）','서버 (필요한 경우 포트 포함)','服务器（需要时包含端口）'],
'address':['Playlist or stream address','Liste veya yayın adresi','Listen- oder Stream-Adresse','Dirección de lista o emisión','Adresse de la liste ou du flux','リストまたはストリームのアドレス','목록 또는 스트림 주소','列表或流地址'],
'username':['Username','Kullanıcı adı','Benutzername','Usuario','Identifiant','ユーザー名','사용자 이름','用户名'],
'password':['Password','Parola','Passwort','Contraseña','Mot de passe','パスワード','비밀번호','密码'],
'save':['Remember source on this device','Kaynağı bu cihazda hatırla','Quelle auf diesem Gerät speichern','Recordar fuente en este dispositivo','Mémoriser sur cet appareil','この端末にソースを保存','이 기기에 소스 저장','在此设备上保存来源'],
'privacy':['Off: session only. On: addresses, playlists and passwords are stored unencrypted on this device. HTTP sends credentials without encryption. Only add sources you may access.','Kapalı: yalnızca bu oturum. Açık: adresler, listeler ve parolalar cihazda şifrelenmeden saklanır. HTTP, bilgileri şifrelemeden iletir. Yalnızca erişim hakkın olan kaynakları ekle.','Aus: nur diese Sitzung. Ein: Adressen, Listen und Passwörter werden unverschlüsselt gespeichert. HTTP überträgt Zugangsdaten unverschlüsselt. Nutze nur erlaubte Quellen.','Desactivado: solo esta sesión. Activado: direcciones, listas y contraseñas se guardan sin cifrar. HTTP envía las credenciales sin cifrar. Usa fuentes autorizadas.','Désactivé : session uniquement. Activé : adresses, listes et mots de passe sont stockés sans chiffrement. HTTP transmet les identifiants en clair. Utilisez des sources autorisées.','オフでは今回のセッションのみ使用します。オンではアドレス、リスト、パスワードを端末に暗号化せず保存します。HTTPでは認証情報も暗号化されません。利用権限のあるソースのみ追加してください。','끄면 이번 세션에서만 사용합니다. 켜면 주소, 목록, 비밀번호가 기기에 암호화 없이 저장됩니다. HTTP는 인증 정보도 암호화하지 않습니다. 이용 권한이 있는 소스만 추가하세요.','关闭时仅本次会话有效。开启后，地址、列表和密码将以未加密形式保存在设备上。HTTP 也不会加密认证信息。请仅添加有权访问的来源。'],
'connect':['Connect','Bağlan','Verbinden','Conectar','Connexion','接続','연결','连接'],
'import':['Import M3U file','M3U dosyası ekle','M3U-Datei importieren','Importar archivo M3U','Importer un fichier M3U','M3Uファイルを読み込む','M3U 파일 가져오기','导入 M3U 文件'],
'imported':['Imported playlist','İçe aktarılan liste','Importierte Liste','Lista importada','Liste importée','読み込んだリスト','가져온 목록','已导入的列表'],
'home':['Home','Ana sayfa','Start','Inicio','Accueil','ホーム','홈','主页'],
'refresh':['Reload','Yenile','Neu laden','Recargar','Recharger','再読み込み','새로 고침','刷新'],
'cancel':['Cancel','İptal','Abbrechen','Cancelar','Annuler','キャンセル','취소','取消'],
'cancelled':['Cancelled. Reload to try again.','İptal edildi. Tekrar denemek için yenile.','Abgebrochen. Zum Wiederholen neu laden.','Cancelado. Recarga para reintentar.','Annulé. Rechargez pour réessayer.','キャンセルしました。再読み込みで再試行できます。','취소되었습니다. 새로 고침으로 다시 시도하세요.','已取消。刷新可重试。'],
'live':['Live TV','Canlı TV','Live-TV','TV en directo','TV en direct','ライブTV','실시간 TV','直播电视'],
'vod':['Movies','Filmler','Filme','Películas','Films','映画','영화','电影'],
'series':['Series','Diziler','Serien','Series','Séries','シリーズ','시리즈','剧集'],
'search':['Search channels or titles','Kanal veya içerik ara','Sender oder Titel suchen','Buscar canales o títulos','Rechercher une chaîne ou un titre','チャンネルやタイトルを検索','채널 또는 제목 검색','搜索频道或片名'],
'all':['All groups','Tüm gruplar','Alle Gruppen','Todos los grupos','Tous les groupes','すべてのグループ','모든 그룹','所有分组'],
'favourites':['Favourites','Favoriler','Favoriten','Favoritos','Favoris','お気に入り','즐겨찾기','收藏'],
'choose':['Choose a channel or title to watch','İzlemek için bir kanal veya içerik seç','Wähle einen Sender oder Titel','Elige un canal o título','Choisissez une chaîne ou un titre','チャンネルや作品を選択してください','시청할 채널이나 제목을 선택하세요','选择要观看的频道或节目'],
'previous':['Previous','Önceki','Zurück','Anterior','Précédent','前へ','이전','上一个'],
'next':['Next','Sonraki','Weiter','Siguiente','Suivant','次へ','다음','下一个'],
'play':['Play','Oynat','Abspielen','Reproducir','Lecture','再生','재생','播放'],
'pause':['Pause','Duraklat','Pause','Pausar','Pause','一時停止','일시 정지','暂停'],
'stop':['Stop','Durdur','Stopp','Detener','Arrêter','停止','정지','停止'],
'fullscreen':['Expand','Büyüt','Vergrößern','Ampliar','Agrandir','拡大','확대','放大'],
'back':['Back','Geri','Zurück','Volver','Retour','戻る','뒤로','返回'],
'backSeries':['Back to series','Dizilere dön','Zur Serienliste','Volver a series','Retour aux séries','シリーズ一覧に戻る','시리즈로 돌아가기','返回剧集列表'],
'volume':['Volume','Ses','Lautstärke','Volumen','Volume','音量','볼륨','音量'],
'url':['Enter a valid HTTP or HTTPS address.','Geçerli bir HTTP veya HTTPS adresi gir.','Gültige HTTP- oder HTTPS-Adresse eingeben.','Introduce una dirección HTTP o HTTPS válida.','Saisissez une adresse HTTP ou HTTPS valide.','有効なHTTPまたはHTTPSアドレスを入力してください。','유효한 HTTP 또는 HTTPS 주소를 입력하세요.','请输入有效的 HTTP 或 HTTPS 地址。'],
'credentials':['Enter the username and password.','Kullanıcı adı ve parolayı gir.','Benutzername und Passwort eingeben.','Introduce usuario y contraseña.','Saisissez identifiant et mot de passe.','ユーザー名とパスワードを入力してください。','사용자 이름과 비밀번호를 입력하세요.','请输入用户名和密码。'],
'empty':['No matching playable entries. Check your source or filters.','Uygun oynatılabilir içerik yok. Kaynağı veya filtreleri kontrol et.','Keine passenden Inhalte. Quelle und Filter prüfen.','No hay contenido compatible. Revisa la fuente o los filtros.','Aucun contenu compatible. Vérifiez la source ou les filtres.','再生できる項目がありません。ソースやフィルターを確認してください。','재생 가능한 항목이 없습니다. 소스나 필터를 확인하세요.','没有匹配的可播放内容。请检查来源或筛选条件。'],
'limit':['Limit exceeded: 20,000 entries, 6 MB per list, 32 sources. Use a smaller list.','Sınır aşıldı: 20.000 içerik, liste başına 6 MB, 32 kaynak. Daha küçük bir liste kullan.','Limit überschritten: 20.000 Einträge, 6 MB je Liste, 32 Quellen. Kleinere Liste nutzen.','Límite: 20.000 entradas, 6 MB por lista y 32 fuentes. Usa una lista menor.','Limite dépassée : 20 000 entrées, 6 Mo par liste, 32 sources. Réduisez la liste.','上限を超えました：2万項目、リスト当たり6 MB、32ソース。小さいリストを使用してください。','한도 초과: 항목 20,000개, 목록당 6 MB, 소스 32개. 더 작은 목록을 사용하세요.','超出限制：20,000 项、每列表 6 MB、32 个来源。请使用较小的列表。'],
'localHLS':['For HLS, add the original web address instead of a downloaded manifest.','HLS için indirilen dosya yerine yayının asıl internet adresini ekle.','Für HLS die ursprüngliche Webadresse statt einer heruntergeladenen Manifestdatei nutzen.','Para HLS, añade la dirección original en vez del manifiesto descargado.','Pour HLS, ajoutez l’adresse d’origine plutôt que le manifeste téléchargé.','HLSはダウンロードしたファイルではなく元のURLを追加してください。','HLS는 다운로드한 파일 대신 원래 웹 주소를 추가하세요.','对于 HLS，请添加原始网址，而不是下载的清单。'],
'response':['The provider returned invalid data. Check the account and server address.','Sağlayıcı geçersiz veri döndürdü. Hesabı ve sunucu adresini kontrol et.','Ungültige Anbieterdaten. Konto und Serveradresse prüfen.','Datos no válidos del proveedor. Revisa la cuenta y el servidor.','Données du fournisseur invalides. Vérifiez le compte et le serveur.','プロバイダーのデータが無効です。アカウントとサーバーを確認してください。','제공자 데이터가 올바르지 않습니다. 계정과 서버를 확인하세요.','服务商返回的数据无效。请检查账户和服务器地址。'],
'network':['Connection failed. Check internet, permissions and the final URL (redirects are disabled). Reload to retry.','Bağlantı başarısız. İnterneti, izinleri ve son URL adresini kontrol et (yönlendirmeler kapalı). Yenileyerek tekrar dene.','Verbindung fehlgeschlagen. Internet, Rechte und endgültige URL prüfen (Weiterleitungen deaktiviert). Neu laden.','Falló la conexión. Revisa internet, permisos y URL final (redirecciones desactivadas). Recarga.','Connexion impossible. Vérifiez internet, autorisations et URL finale (redirections désactivées). Rechargez.','接続に失敗しました。通信、権限、最終URLを確認して再読み込みしてください（リダイレクト無効）。','연결 실패. 인터넷, 권한, 최종 URL을 확인하세요(리디렉션 비활성화). 새로 고침으로 재시도하세요.','连接失败。请检查网络、权限和最终 URL（已禁用重定向），然后刷新。'],
'auth':['Account rejected or expired. Check your credentials.','Hesap reddedildi veya süresi doldu. Giriş bilgilerini kontrol et.','Konto abgelehnt oder abgelaufen. Zugangsdaten prüfen.','Cuenta rechazada o caducada. Revisa las credenciales.','Compte refusé ou expiré. Vérifiez les identifiants.','認証拒否または期限切れです。認証情報を確認してください。','계정 거부 또는 만료. 인증 정보를 확인하세요.','账户被拒绝或已过期。请检查认证信息。'],
'file':['Cannot read this file. Choose an M3U playlist.','Dosya okunamadı. Bir M3U listesi seç.','Datei nicht lesbar. M3U-Liste auswählen.','No se puede leer el archivo. Elige una lista M3U.','Fichier illisible. Choisissez une liste M3U.','ファイルを読み込めません。M3Uリストを選択してください。','파일을 읽을 수 없습니다. M3U 목록을 선택하세요.','无法读取文件。请选择 M3U 列表。'],
'playback':['Playback failed. The stream may be unavailable or its codec/DRM unsupported. Try another entry.','Yayın açılamadı. Yayın kapalı veya kodek/DRM desteklenmiyor olabilir. Başka bir içerik dene.','Wiedergabe fehlgeschlagen. Stream nicht verfügbar oder Codec/DRM nicht unterstützt. Anderen Eintrag versuchen.','Error de reproducción. Emisión no disponible o códec/DRM no compatible. Prueba otra entrada.','Lecture impossible. Flux indisponible ou codec/DRM non pris en charge. Essayez un autre contenu.','再生できません。配信停止や未対応コーデック・DRMの可能性があります。別の項目を試してください。','재생 실패. 스트림이 없거나 코덱/DRM이 지원되지 않을 수 있습니다. 다른 항목을 시도하세요.','播放失败。流可能不可用，或编解码器/DRM不受支持。请尝试其他内容。'],
'storage':['Could not save changes. Device storage may be full.','Değişiklikler kaydedilemedi. Cihaz depolaması dolu olabilir.','Speichern fehlgeschlagen. Speicher möglicherweise voll.','No se pudo guardar. El almacenamiento puede estar lleno.','Enregistrement impossible. Le stockage est peut-être plein.','保存できません。ストレージの空き容量を確認してください。','저장하지 못했습니다. 저장 공간이 부족할 수 있습니다.','无法保存更改。设备存储可能已满。'],
}

def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')

if __name__=='__main__':
    for idx,lang in enumerate(LANGS):write(SRC/'lang'/f'{lang}.json',{k:v[idx] for k,v in TEXT.items()})
    desc=['M3U playlists, Xtream live TV, movies and series.','M3U listeleri, Xtream canlı TV, filmler ve diziler.','M3U-Listen, Xtream Live-TV, Filme und Serien.','Listas M3U, TV Xtream, películas y series.','Listes M3U, TV Xtream, films et séries.','M3Uリスト、XtreamライブTV、映画とシリーズ。','M3U 목록, Xtream 실시간 TV, 영화와 시리즈.','M3U 列表、Xtream 直播、电影和剧集。']
    subtitle=['Your playlists. Your television.','Senin listelerin. Senin televizyonun.','Deine Listen. Dein Fernsehen.','Tus listas. Tu televisión.','Vos listes. Votre télévision.','自分のリストでテレビを楽しむ','내 목록으로 즐기는 TV','你的列表，你的电视。']
    write(SRC/'app.json',{'id':'com.sonerx7.nex-ip-tv','name':dict.fromkeys(LANGS,'Nex IP TV'),'description':dict(zip(LANGS,desc)),'version':'1.1.0','author':'Soner Çakır (sonerx7)','homepage':'https://github.com/sonerx7/Nexvyn-OS-NX','license':'GPL-3.0-or-later','category':'media','runtime':'js','main':'main.js','minSdk':'1.9','targetSdk':'1.16','icon':'icon.png','permissions':['network'],'window':{'width':1180,'height':700,'minWidth':920,'minHeight':620,'resizable':True}})
    write(ROOT/'store.json',{'kind':'app','features':['online','touch','controller','keyboard'],'tech':'javascript','tags':['iptv','m3u','m3u8','xtream','television','video'],'age':'teen','subtitle':dict(zip(LANGS,subtitle)),'description':{lang:desc[i]+'\n\n'+TEXT['intro'][i]+'\n\n'+TEXT['privacy'][i] for i,lang in enumerate(LANGS)},'changelog':{'en':'New first-run setup with country playlists, channel artwork, and a redesigned player.','tr':'Ülke listeli ilk kurulum, kanal logoları ve yeni oynatıcı tasarımı.'},'shots':[['dark 0','wait 1'],['wclick 0.65 0.94','wait 1'],['wclick 0.32 0.25','wait 1'],['wclick 0.84 0.055','wait 1','wclick 0.14 0.42','wait 10'],['dark 1','wait 1','wclick 0.12 0.53','wait 15']]})
