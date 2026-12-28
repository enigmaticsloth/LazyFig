// Generated RGB PSD/PSB with raw planes, tagged type layers and a composite.
// The layer names deliberately do not contain their text.
(async () => {
  const post = value => window.webkit.messageHandlers.testResult.postMessage(value);
  const check = (ok, message) => {
    if(!ok) throw new Error(message);
    post({log:'PASS: '+message});
  };
  const ascii = s => [...new TextEncoder().encode(s)];
  const u16 = n => [n>>>8 & 255, n & 255];
  const u32 = n => [...u16(n>>>16), ...u16(n)];
  const f64 = n => {
    const b = new ArrayBuffer(8);
    new DataView(b).setFloat64(0,n);
    return [...new Uint8Array(b)];
  };
  const wide = s => s.split('').flatMap(c => u16(c.charCodeAt(0)));
  const text = s => [...u32(s.length+1), ...wide(s), 0, 0];
  const engineString = s => [40,254,255, ...wide(s).flatMap(b => [40,41,92].includes(b) ? [92,b] : [b]), 41];
  const key = s => [...u32(s.length === 4 ? 0 : s.length), ...ascii(s)];
  const descriptor = (name,fields) => [...text(''), ...key(name), ...u32(fields.length),
    ...fields.flatMap(([k,type,data]) => [...key(k), ...ascii(type), ...data])];
  const value = (k,v) => [k,'enum',[...key(k), ...key(v)]];
  const label = 'α (A) 測試\rB\\C';
  function typeTag(kind){
    const mixed = kind === 'mixed';
    const style = size => '<< /StyleSheet << /StyleSheetData << /Font 0 /FontSize '+size+
      ' /FauxItalic true /FillColor << /Type 1 /Values [ 1 .2 .4 .6 ] >> >> >> >>';
    const engine = [
      ...ascii('<< /EngineDict << /Editor << /Text '), ...engineString(label+'\r'),
      ...ascii(' >> /StyleRun << /RunArray [ '+style(10)+(mixed ? style(9) : '')+
        ' ] /RunLengthArray [ '+(mixed ? '1 '+label.length : label.length+1)+' ] >> >> /ResourceDict << /FontSet [ << /Name '),
      ...engineString('Arial-BoldMT'), ...ascii(' >> ] >> >>')
    ];
    const bytes = [
      ...u16(1), ...[1.5,0,kind === 'skew' ? 1 : 0,1.5,9,24].flatMap(f64), ...u16(50), ...u32(16),
      ...descriptor('TxLr',[
        ['Txt ','TEXT',text(label)], value('Ornt','Hrzn'),
        ['bounds','Objc',descriptor('bounds',[['Left','UntF',[...ascii('#Pxl'),...f64(0)]]])],
        ['EngineData','tdta',[...u32(engine.length),...engine]]
      ]),
      ...u16(1), ...u32(16), ...descriptor('warp',[value('warpStyle',kind === 'warp' ? 'warpArc' : 'warpNone')]),
      ...Array(16).fill(0)
    ];
    if(kind === 'broken') bytes.length = 100;
    return [...ascii('8BIMTySh'), ...u32(bytes.length), ...bytes, ...(bytes.length % 2 ? [0] : [])];
  }
  function fixture(version, kinds){
    const length = n => version === 2 ? [...u32(0), ...u32(n)] : u32(n);
    const width = 120, height = 60, w = 90, h = 36;
    const records = [], channels = [];
    for(const [i,kind] of kinds.entries()){
      const name = ascii('Tag '+i);
      const extra = [...u32(0), ...u32(0), name.length, ...name, 0, 0,
        ...(kind === 'image' ? [] : typeTag(kind))];
      records.push(...[12,9,12+h,9+w].flatMap(u32), ...u16(3),
        ...[0,1,2].flatMap(c => [...u16(c), ...length(2+w*h)]),
        ...ascii('8BIMnorm'), 153, 0, 0, 0, ...u32(extra.length), ...extra);
      for(const c of [51,102,153]) channels.push(...u16(0), ...Array(w*h).fill(c));
    }
    const li = [...u16(kinds.length), ...records, ...channels];
    const section = [...length(li.length), ...li, ...u32(0)];
    const bytes = Uint8Array.from([
      ...ascii('8BPS'), ...u16(version), ...Array(6).fill(0), ...u16(3), ...u32(height), ...u32(width),
      ...u16(8), ...u16(3), ...u32(0), ...u32(0), ...length(section.length), ...section,
      ...u16(0), ...Array(width*height*3).fill(255)
    ]);
    return new File([bytes], version === 2 ? 'synthetic.psb' : 'synthetic.psd');
  }
  async function importChoice(file,button,editable){
    const pending = importImageFiles([file]);
    for(let i = 0; i < 100 && !$('layerDlg').open; i++) await new Promise(r => setTimeout(r,30));
    check($('layerDlg').open && !$('layerTextOption').hidden && $('layerText').checked,
      'Editable text is offered by default for '+file.name);
    if(!editable) $('layerText').click();
    $(button).click();
    await pending;
  }
  try{
    const file = fixture(1,['image','mixed','broken','skew','warp','text']);
    await importChoice(file,'layerSplit',true);
    check(doc.shapes.length === 6 && doc.shapes.slice(0,5).every(s => s.type === 'image' && assets[s.asset]),
      'Plain, mixed, broken, skewed and warped layers retain their pixels');
    const s = doc.shapes[5];
    check(s.type === 'text' && s.text === label.replace('\r','\n') && s.name === 'Tag 5',
      'TySh supplies actual Unicode text, escaped punctuation and line breaks independently of the layer name');
    check(s.size === 15 && s.x === 9 && Math.abs(s.y+s.size*.88-24) < .001 &&
      s.opacity === .6 && s.color === '#336699' && s.family === 'arial' && s.bold && s.italic,
      'Scale, baseline, opacity, colour and basic style are preserved');
    startTextEdit(s.id);
    txtEdit.value = 'Edited';
    commitTextEdit();
    check(projectSnapshot().tabs[activeTab].doc.shapes[5].text === 'Edited',
      'The imported label can be edited and saved');
    undo();
    check(doc.shapes[5].text === label.replace('\r','\n'), 'Undo restores the imported text');
    newTab();
    await importChoice(file,'layerSplit',false);
    check(doc.shapes.length === 6 && doc.shapes.every(s => s.type === 'image') && doc.shapes[5].y === 12,
      'Turning off editable text restores the original raster placement');
    newTab();
    const single = fixture(2,['text']);
    await importChoice(single,'layerSplit',true);
    check(doc.shapes.length === 1 && doc.shapes[0].text === label.replace('\r','\n'),
      'A single-layer PSB is also eligible for editable text');
    newTab();
    await importChoice(file,'layerFlat',true);
    check(doc.shapes.length === 1 && doc.shapes[0].type === 'image' && doc.shapes[0].w === 120,
      'Flatten still uses the PSD composite');
    post({passed:true});
  }catch(error){ post({log:'FAIL: '+error.message+'\n'+error.stack,passed:false}); }
})();
