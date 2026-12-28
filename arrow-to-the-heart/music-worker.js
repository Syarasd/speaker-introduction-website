/* writes the song off the main thread so the page stays quick */
importScripts('engine.js', 'timeline.js', 'music.js');
onmessage = () => { const wav = toWav(renderSong()); postMessage(wav, [wav]); };
