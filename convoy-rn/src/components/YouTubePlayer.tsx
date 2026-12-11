// YouTube's own embedded player (IFrame Player API) inside a WebView, driven
// by Convoy's controls. This is the standard embed: ads and YouTube's terms
// apply as usual. Kept visible (small) as the embed requires.
import { useEffect, useMemo, useRef, type ComponentType, type Ref } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView as RNWebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';

// react-native-webview's class typing collapses to `never` props under TS 6 (P defaults to undefined).
type WebHandle = { injectJavaScript(js: string): void };
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebHandle> }>;
import { music } from '../state/music';

const ERRORS: Record<number, string> = {
  2: 'YouTube did not accept this track',
  5: 'This track cannot play here',
  100: 'Track was removed from YouTube',
  101: 'The owner blocks playing this outside YouTube — skipping',
  150: 'The owner blocks playing this outside YouTube — skipping',
  152: 'YouTube refused to play inside the app',
  153: 'YouTube refused to play inside the app',
};

/** The page the WebView loads. Served with an https base URL so the embed gets a proper origin/referrer. */
const ORIGIN = 'https://convoy.local';
const HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#p{position:absolute;inset:0;width:100%;height:100%}</style></head>
<body><div id="p"></div>
<script>
var post=function(o){window.ReactNativeWebView.postMessage(JSON.stringify(o))};
var player=null,ready=false,queued=null,timer=null;
window.cmd=function(c){
  if(c.t==='load'){ if(!ready){queued=c.id;return;} player.loadVideoById(c.id); }
  else if(!player||!ready) return;
  else if(c.t==='play') player.playVideo();
  else if(c.t==='pause') player.pauseVideo();
  else if(c.t==='seek') player.seekTo(c.s,true);
};
function onYouTubeIframeAPIReady(){
  player=new YT.Player('p',{width:'100%',height:'100%',playerVars:{playsinline:1,controls:0,disablekb:1,rel:0,modestbranding:1,origin:'${ORIGIN}'},
    events:{
      onReady:function(){ready=true;post({t:'ready'});if(queued){player.loadVideoById(queued);queued=null;}
        clearInterval(timer);timer=setInterval(function(){try{post({t:'time',pos:player.getCurrentTime()||0,dur:player.getDuration()||0})}catch(e){}},1000);},
      onStateChange:function(e){post({t:'state',s:e.data})},
      onError:function(e){post({t:'error',code:e.data})}
    }});
}
</script>
<script src="https://www.youtube.com/iframe_api" onerror="window.ReactNativeWebView.postMessage(JSON.stringify({t:'neterr'}))"></script>
</body></html>`;

export function YouTubePlayer({ style }: { style?: StyleProp<ViewStyle> }) {
  const web = useRef<WebHandle>(null);
  const source = useMemo(() => ({ html: HTML, baseUrl: ORIGIN }), []);

  useEffect(() => {
    const send = (o: object) => web.current?.injectJavaScript(`window.cmd(${JSON.stringify(o)});true;`);
    music.attach({
      load: (id) => send({ t: 'load', id }),
      play: () => send({ t: 'play' }),
      pause: () => send({ t: 'pause' }),
      seek: (s) => send({ t: 'seek', s }),
    });
    return () => music.attach(null);
  }, []);

  const onMessage = (e: WebViewMessageEvent) => {
    let m: any;
    try {
      m = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (m.t === 'state') {
      if (m.s === 1) music.onPlaying();
      else if (m.s === 2) music.onPaused();
      else if (m.s === 3) music.onBuffering();
      else if (m.s === 0) music.onEnded();
    } else if (m.t === 'time') music.onTime(m.pos, m.dur);
    else if (m.t === 'error') music.onError(ERRORS[m.code] ?? `YouTube error ${m.code}`, m.code === 152 || m.code === 153 || m.code === 5);
    else if (m.t === 'neterr') music.onError('Could not reach YouTube', true);
  };

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#000' }, style]}>
      <WebView
        ref={web}
        source={source}
        originWhitelist={['*']}
        onMessage={onMessage}
        javaScriptEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsPictureInPictureMediaPlayback={false}
        scrollEnabled={false}
        bounces={false}
        style={{ flex: 1, backgroundColor: '#000' }}
      />
    </View>
  );
}
