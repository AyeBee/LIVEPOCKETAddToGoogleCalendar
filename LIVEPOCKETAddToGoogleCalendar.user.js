// ==UserScript==
// @name         livepocketのイベント概要Googleカレンダー連携
// @namespace    http://ayebee.net/
// @version      1.3
// @description  livepocketのイベント概要ページに、イベント内容のGoogleカレンダー登録ボタンを追加します。
// @author       ayebee
// @match        https://livepocket.jp/e/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=livepocket.jp
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    // @match also covers child pages (e.g. /e/<id>/map); skip those.
    if (!/^\/e\/[^/]+\/?$/.test(location.pathname)) return;
    const overview = document.querySelector('.event-detail-info__list');
    const title = document.querySelector('main h1')?.textContent.trim();
    const linkId = 'livepocket-add-to-google-calendar';
    if (!overview || !title || document.getElementById(linkId)) return;

    const field = name => overview.querySelector(`.event-detail-info__${name}`)
        ?.closest('dt')?.nextElementSibling;
    // The translation widget can change month names and artist names.
    const event = [...document.querySelectorAll('script[type="application/ld+json"]')]
        .map(script => {
            try { return JSON.parse(script.textContent); } catch { return null; }
        }).find(item => item?.['@type'] === 'Event');

    const compactDay = (year, month, day) => {
        const date = new Date(Date.UTC(+year, +month - 1, +day));
        if (date.getUTCFullYear() !== +year || date.getUTCMonth() + 1 !== +month ||
            date.getUTCDate() !== +day) return null;
        return date.toISOString().slice(0, 10);
    };
    const visibleDays = [...(field('date')?.textContent ?? '')
        .matchAll(/(\d{4})[年/-]\s*(\d{1,2})[月/-]\s*(\d{1,2})/g)]
        .map(([, y, m, d]) => compactDay(y, m, d));
    const structuredDay = value => {
        const parts = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})(?:T|$)/);
        return parts ? compactDay(...parts.slice(1)) : null;
    };
    const firstDay = visibleDays[0] ?? structuredDay(event?.startDate);
    const lastDay = visibleDays[1] ?? structuredDay(event?.endDate) ?? firstDay;
    if (!firstDay || lastDay < firstDay) return;

    const timeField = field('time');
    const slots = [...(timeField?.querySelectorAll('.event-detail-info-time') ?? [])];
    const readTime = value => {
        const match = value?.trim().match(/^(\d{1,2})[:：]([0-5]\d)\s*(?:[〜～~])?$/);
        return match && +match[1] < 24 ? `${match[1].padStart(2, '0')}:${match[2]}` : null;
    };
    const readSlot = pattern => {
        const slot = slots.find(node => pattern.test(node.querySelector('dt')?.textContent.trim() ?? ''));
        return readTime(slot?.querySelector('dd')?.textContent);
    };
    const show = readSlot(/^(開演(?:時間)?|開始(?:時間)?|Curtain time|Start time)$/i);
    const doors = readSlot(/^(開場(?:時間)?|Opening hours|Doors(?: open)?)$/i);
    const end = readSlot(/^(終演(?:時間)?|終了(?:時間)?|End time|Closing time)$/i);
    const mainSlot = timeField?.querySelector('.event-detail-info-time--large');
    // Do not interpret JSON-LD midnight placeholders or secondary times as the start.
    const start = show ?? readTime(mainSlot?.querySelector('dd')?.textContent) ?? doors;

    const addDay = value => {
        const date = new Date(`${value}T00:00:00Z`);
        date.setUTCDate(date.getUTCDate() + 1);
        return date.toISOString().slice(0, 10);
    };
    const withoutDashes = day => day.replaceAll('-', '');
    const timestamp = (day, time) => new Date(`${day}T${time}:00+09:00`);
    const utc = date => date.toISOString().replace(/[-:]/g, '').replace('.000', '');
    let dates, note;
    if (start && firstDay === lastDay) {
        const begin = timestamp(firstDay, start);
        const explicitEnd = end && end > start ? timestamp(firstDay, end) : null;
        // Calendar's event template requires an end. Use an editable placeholder
        // when LivePocket doesn't give a same-day end later than the start.
        const finish = explicitEnd ?? new Date(begin.getTime() + 60 * 60 * 1000);
        dates = `${utc(begin)}/${utc(finish)}`;
        if (!explicitEnd) note = '終演時刻は未確認。終了は開始の1時間後を仮設定しています。';
    } else {
        dates = `${withoutDashes(firstDay)}/${withoutDashes(addDay(lastDay))}`;
        note = firstDay === lastDay ? '開始時刻の記載がないため終日で登録します。'
            : '複数日程のため終日で仮設定しています。参加日時に合わせて編集してください。';
    }

    const venue = field('place')?.cloneNode(true);
    venue?.querySelectorAll('.event-detail-info__link-box').forEach(node => node.remove());
    const place = venue?.textContent.replace(/\s+/g, ' ').trim() || event?.location?.name || '';
    const performers = Array.isArray(event?.performer) ? event.performer : [event?.performer];
    const artists = performers.map(person => person?.name).filter(Boolean).join('、')
        || [...(field('cast')?.querySelectorAll('a') ?? [])].map(a => a.textContent.trim()).join('、');
    const detailsNode = document.getElementById('ev_01_txt');
    const description = (detailsNode?.innerText ?? detailsNode?.textContent)?.trim();
    const details = [
        artists && `出演者: ${artists}`,
        doors && `開場: ${doors}`,
        show && `開演: ${show}`,
        place && `会場: ${place}`,
        note,
        `${location.origin}${location.pathname}`,
        description,
    ].filter(Boolean).join('\n');

    const calendar = new URL('https://calendar.google.com/calendar/render');
    calendar.search = new URLSearchParams({
        action: 'TEMPLATE', text: title, dates, ctz: 'Asia/Tokyo', location: place, details,
    });
    const link = document.createElement('a');
    link.id = linkId;
    link.className = 'text-link';
    link.textContent = 'Google Calendar に登録';
    link.href = calendar.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const wrapper = document.createElement('p');
    wrapper.append(link);
    overview.after(wrapper);
})();
