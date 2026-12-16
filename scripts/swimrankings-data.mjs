const strokes = {
  Freestyle: 'libre',
  Backstroke: 'dos',
  Breaststroke: 'brasse',
  Butterfly: 'papillon',
  Medley: 'QNI',
};

const months = {
  Jan: 1,
  Feb: 2,
  Mar: 3,
  Apr: 4,
  May: 5,
  Jun: 6,
  Jul: 7,
  Aug: 8,
  Sep: 9,
  Oct: 10,
  Nov: 11,
  Dec: 12,
};

function parseDate(value) {
  const match = /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/.exec(value);
  if (!match || !months[match[2]]) throw new Error(`Date de résultat non reconnue : ${value}`);
  const day = Number(match[1]);
  const month = months[match[2]];
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Date de résultat invalide : ${value}`);
  }
  return `${match[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function normalizeAthlete(raw, athleteId, sourceUrl) {
  if (!/^\d+$/.test(athleteId)) throw new Error('L’identifiant du nageur doit être numérique.');
  if (!raw.name || !raw.birthYear || !Array.isArray(raw.rows) || raw.rows.length === 0) {
    throw new Error('Profil ou tableau des meilleurs temps absent ou incomplet.');
  }
  if (!/^\d{4}$/.test(raw.birthYear)) throw new Error('Année de naissance non reconnue.');
  const sex =
    raw.genderImage === 'gender1.png'
      ? 'hommes'
      : raw.genderImage === 'gender2.png'
        ? 'femmes'
        : null;
  if (sex === null) throw new Error('Catégorie du nageur non reconnue.');

  const performances = raw.rows.map((row, index) => {
    if (!row.event || !row.course || !row.time || !row.date || !row.resultUrl) {
      throw new Error(`Résultat incomplet à la ligne ${index + 1}.`);
    }
    if (!/^(?:(?:\d+):[0-5]\d|\d+)\.\d{1,2}$/.test(row.time)) {
      throw new Error(`Temps non reconnu à la ligne ${index + 1} : ${row.time}`);
    }
    const match = /^(\d+)m (Freestyle|Backstroke|Breaststroke|Butterfly|Medley)( Lap)?$/.exec(
      row.event
    );
    if (!match) throw new Error(`Épreuve non reconnue à la ligne ${index + 1} : ${row.event}`);
    const points = row.points === '-' ? null : Number(row.points);
    if (points !== null && (!/^\d+$/.test(row.points) || !Number.isSafeInteger(points))) {
      throw new Error(`Points non reconnus à la ligne ${index + 1} : ${row.points}`);
    }
    return {
      event: match[3] ? null : `${match[1]}m ${strokes[match[2]]}`,
      sourceEvent: row.event,
      split: Boolean(match[3]),
      course: row.course,
      time: row.time,
      points,
      date: parseDate(row.date),
      city: row.city,
      meet: row.meet,
      resultUrl: row.resultUrl,
    };
  });

  return {
    schemaVersion: 1,
    source: sourceUrl,
    athleteId,
    athlete: { name: raw.name, birthYear: Number(raw.birthYear), sex },
    period: 'alltime',
    performances,
  };
}
