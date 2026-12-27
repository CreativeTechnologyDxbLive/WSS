import React, { useEffect, useState } from 'react';

function ImageSourceField({ label, value, preview, media, onUpload, onSelect, onRemove }) {
  return <div className="image-source-field">
    <b>{label}</b>
    {(preview || value) && <img className="image-source-preview" src={preview || value} alt={label} />}
    <div className="image-source-actions">
      <label className="outline">Upload new image<input hidden type="file" accept="image/png,image/jpeg,image/svg+xml" onChange={onUpload} /></label>
      <div className="media-picker-grid"><span>Choose from media library</span>{media.map(item => <button type="button" className="media-picker-item" key={item._id} onClick={() => onSelect(item.url)}><img src={item.url} alt={item.name}/><small>{item.name}</small></button>)}</div>
      {(preview || value) && <button type="button" className="remove-media" onClick={onRemove}>Remove</button>}
    </div>
  </div>;
}

export function ManagedAnnouncementEditor({ initial, onDone, apiUrl, auth, emptyForm, AnnouncementPreview }) {
  const [form, setForm] = useState(() => { const value = initial || emptyForm(); return { ...value, scheduledAt: value.scheduledAt ? new Date(value.scheduledAt).toISOString().slice(0, 16) : '', expiresAt: value.expiresAt ? new Date(value.expiresAt).toISOString().slice(0, 16) : '' }; });
  const [files, setFiles] = useState({ header: null, top: null, background: null, image: null, speakers: [] });
  const [rawFiles, setRawFiles] = useState({ header: null, top: null, background: null, image: null, speakers: [] });
  const [media, setMedia] = useState([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const edit = Boolean(form._id);
  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));

  useEffect(() => {
    fetch(`${apiUrl}/api/media`, { headers: auth() }).then(response => response.ok ? response.json() : []).then(setMedia).catch(() => setMedia([]));
  }, [apiUrl]);

  const choose = async (key, event, index) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const value = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
    if (index === undefined) {
      setRawFiles(current => ({ ...current, [key]: file }));
      setFiles(current => ({ ...current, [key]: value }));
    } else {
      setRawFiles(current => { const speakers = [...current.speakers]; speakers[index] = file; return { ...current, speakers }; });
      setFiles(current => { const speakers = [...current.speakers]; speakers[index] = value; return { ...current, speakers }; });
    }
  };

  const selectMedia = (key, url, index) => {
    if (index === undefined) {
      const field = key === 'header' ? 'headerImageUrl' : key === 'top' ? 'topImageUrl' : key === 'background' ? 'backgroundImageUrl' : 'imageUrl';
      update(field, url); setFiles(current => ({ ...current, [key]: null })); setRawFiles(current => ({ ...current, [key]: null }));
    } else update('speakers', form.speakers.map((speaker, itemIndex) => itemIndex === index ? { ...speaker, imageUrl: url } : speaker));
  };

  const remove = (key, index) => {
    if (index === undefined) {
      const field = key === 'header' ? 'headerImageUrl' : key === 'top' ? 'topImageUrl' : key === 'background' ? 'backgroundImageUrl' : 'imageUrl';
      update(field, ''); setFiles(current => ({ ...current, [key]: null })); setRawFiles(current => ({ ...current, [key]: null }));
    } else update('speakers', form.speakers.map((speaker, itemIndex) => itemIndex === index ? { ...speaker, imageUrl: '' } : speaker));
  };

  const save = async status => {
    setSaving(true); setMessage('');
    try {
      const payload = {
        name: form.name, title: { en: form.titleEn, ar: form.titleAr }, headerText: { en: form.headerEn, ar: form.headerAr },
        description: { en: form.descriptionEn, ar: form.descriptionAr }, headerImageUrl: form.headerImageUrl || '', topImageUrl: form.topImageUrl || '',
        backgroundImageUrl: form.backgroundImageUrl || '', imageUrl: form.imageUrl || '',
        speakers: form.speakers.map(speaker => ({ name: { en: speaker.nameEn, ar: speaker.nameAr }, position: { en: speaker.positionEn, ar: speaker.positionAr }, imageUrl: speaker.imageUrl || '' })),
        showSpeakers: form.showSpeakers, presentationMode: form.presentationMode, topImageFit: form.topImageFit, topImagePosition: form.topImagePosition,
        headerFontSize: Number(form.headerFontSize), descriptionFontSize: Number(form.descriptionFontSize), headerColor: form.headerColor, descriptionColor: form.descriptionColor,
        speakerNameColor: form.speakerNameColor, speakerBioColor: form.speakerBioColor, speakerNameFontSize: Number(form.speakerNameFontSize), speakerBioFontSize: Number(form.speakerBioFontSize), speakerNameFontFamily: form.speakerNameFontFamily, speakerNameFontWeight: Number(form.speakerNameFontWeight), speakerNameLineHeight: Number(form.speakerNameLineHeight), speakerBioFontFamily: form.speakerBioFontFamily, speakerBioFontWeight: Number(form.speakerBioFontWeight), speakerBioLineHeight: Number(form.speakerBioLineHeight),
        backgroundColor: form.backgroundColor, scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : new Date().toISOString(), expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : new Date(Date.now() + Number(form.durationSeconds || 300) * 1000).toISOString(),
        durationSeconds: Number(form.durationSeconds || 300), priority: Number(form.priority || 1), targetLanguage: form.targetLanguage, targetOrientation: form.targetOrientation, displayType: 'fullscreen', status
      };
      const response = await fetch(`${apiUrl}/api/announcements${edit ? `/${form._id}` : ''}`, { method: edit ? 'PUT' : 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const item = await response.json(); if (!response.ok) throw Error(item.error || 'Unable to save announcement');
      const assets = [['header', 'headerImageUrl'], ['top', 'topImageUrl'], ['background', 'backgroundImageUrl'], ['image', 'imageUrl']].filter(([key]) => rawFiles[key]).map(([fieldKey, field]) => ({ field, file: rawFiles[fieldKey] }));
      rawFiles.speakers.forEach((file, speakerIndex) => { if (file) assets.push({ field: 'speakerImageUrl', speakerIndex, file }); });
      await Promise.all(assets.map(async asset => { const query = new URLSearchParams({ field: asset.field }); if (Number.isInteger(asset.speakerIndex)) query.set('speakerIndex', String(asset.speakerIndex)); const upload = await fetch(`${apiUrl}/api/announcements/${item._id}/binary?${query}`, { method: 'POST', headers: { ...auth(), 'Content-Type': asset.file.type || 'application/octet-stream' }, body: asset.file }); if (!upload.ok) throw Error((await upload.json()).error || 'Image upload failed'); }));
      setMessage('Saved'); onDone();
    } catch (error) { setMessage(error.message); } finally { setSaving(false); }
  };

  const field = (label, key, type = 'text') => <label>{label}<input type={type} value={form[key] || ''} onChange={event => update(key, event.target.value)} /></label>;
  const image = (label, key, fieldName, index) => { const preview = index === undefined ? files[key] : files.speakers[index]; const value = index === undefined ? form[fieldName] : form.speakers[index]?.imageUrl; return <ImageSourceField label={label} value={value} preview={preview} media={media} onUpload={event => choose(key, event, index)} onSelect={url => selectMedia(key, url, index)} onRemove={() => remove(key, index)} />; };
  const addSpeaker = () => update('speakers', [...form.speakers, { nameEn: '', nameAr: '', positionEn: '', positionAr: '', imageUrl: '' }]);

  return <div className="announcement-composer">
    <div className="composer-head"><div><h3>{edit ? 'Edit announcement' : 'Create announcement'}</h3><p>Existing images are preserved until you replace or remove them.</p></div><button className="outline" onClick={onDone}>Back to announcements</button></div>
    {field('Announcement name', 'name')}
    <div className="announcement-mode"><label><input type="radio" checked={form.presentationMode === 'content'} onChange={() => update('presentationMode', 'content')} /> Header image + content</label><label><input type="radio" checked={form.presentationMode === 'image'} onChange={() => update('presentationMode', 'image')} /> Full image</label></div>
    {form.presentationMode === 'content' ? <>
      <div className="composer-grid">{field('Header text (EN)', 'headerEn')}{field('Header text (AR)', 'headerAr')}{field('Title (EN)', 'titleEn')}{field('Title (AR)', 'titleAr')}<label>Description (EN)<textarea rows="4" value={form.descriptionEn || ''} onChange={event => update('descriptionEn', event.target.value)} /></label><label>Description (AR)<textarea dir="rtl" rows="4" value={form.descriptionAr || ''} onChange={event => update('descriptionAr', event.target.value)} /></label></div>
      <div className="announcement-style-grid">{field('Title size (px)', 'headerFontSize', 'number')}{field('Description size (px)', 'descriptionFontSize', 'number')}<label>Title color<input type="color" value={form.headerColor} onChange={event => update('headerColor', event.target.value)} /></label><label>Description color<input type="color" value={form.descriptionColor} onChange={event => update('descriptionColor', event.target.value)} /></label><label>Background color<input type="color" value={form.backgroundColor} onChange={event => update('backgroundColor', event.target.value)} /></label><b className="style-group-label">Speaker name</b><label>Font family<select value={form.speakerNameFontFamily || 'Archivo'} onChange={event => update('speakerNameFontFamily', event.target.value)}><option>Archivo</option></select></label>{field('Size (px)', 'speakerNameFontSize', 'number')}{field('Line height (px)', 'speakerNameLineHeight', 'number')}<label>Weight<select value={form.speakerNameFontWeight || 600} onChange={event => update('speakerNameFontWeight', event.target.value)}><option value="600">SemiBold</option><option value="700">Bold</option><option value="400">Regular</option></select></label><label>Color<input type="color" value={form.speakerNameColor} onChange={event => update('speakerNameColor', event.target.value)} /></label><b className="style-group-label">Speaker position</b><label>Font family<select value={form.speakerBioFontFamily || 'Archivo'} onChange={event => update('speakerBioFontFamily', event.target.value)}><option>Archivo</option></select></label>{field('Size (px)', 'speakerBioFontSize', 'number')}{field('Line height (px)', 'speakerBioLineHeight', 'number')}<label>Weight<select value={form.speakerBioFontWeight || 600} onChange={event => update('speakerBioFontWeight', event.target.value)}><option value="600">SemiBold</option><option value="700">Bold</option><option value="400">Regular</option></select></label><label>Color<input type="color" value={form.speakerBioColor} onChange={event => update('speakerBioColor', event.target.value)} /></label></div>
      <div className="announcement-image-grid">{image('Announcement header image', 'header', 'headerImageUrl')}{image('Top image before content', 'top', 'topImageUrl')}{image('Background image', 'background', 'backgroundImageUrl')}</div>
      <div className="speaker-editor"><div className="speaker-editor-head"><b>Speakers</b><button type="button" className="outline" onClick={addSpeaker}>Add speaker</button></div>{form.speakers.map((speaker, index) => <div className="speaker-editor-row" key={index}>{['nameEn', 'positionEn', 'nameAr', 'positionAr'].map(key => <label key={key}>{key.replace('En', ' EN').replace('Ar', ' AR')}<input value={speaker[key] || ''} onChange={event => update('speakers', form.speakers.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: event.target.value } : item))} /></label>)}{image('Speaker image', 'speakers', 'imageUrl', index)}</div>)}</div>
    </> : image('Full announcement image', 'image', 'imageUrl')}
    <div className="composer-grid">{field('Publish time (UAE)', 'scheduledAt', 'datetime-local')}{field('Expiration time (UAE)', 'expiresAt', 'datetime-local')}{field('Duration (seconds)', 'durationSeconds', 'number')}{field('Priority', 'priority', 'number')}<label>Language<select value={form.targetLanguage} onChange={event => update('targetLanguage', event.target.value)}><option value="both">English and Arabic</option><option value="en">English</option><option value="ar">Arabic</option></select></label><label>Orientation<select value={form.targetOrientation} onChange={event => update('targetOrientation', event.target.value)}><option value="both">Both orientations</option><option value="landscape">16:9 Landscape</option><option value="portrait">9:16 Portrait</option></select></label></div>
    <AnnouncementPreview form={form} files={files}/><div className="composer-actions"><button className="outline" disabled={saving} onClick={() => save('draft')}>Save draft</button><button className="primary" disabled={saving} onClick={() => save(form.scheduledAt ? 'scheduled' : 'published')}>{saving ? 'Saving…' : edit ? 'Save changes' : 'Save announcement'}</button></div>{message && <div className="composer-message">{message}</div>}
  </div>;
}
