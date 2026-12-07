// ============================================================================
// HELPERS: FILTER LAPORAN & GENERATOR PDF RESMI (A4 & F4) — jsPDF + AutoTable
// ============================================================================

function computeFilteredReport(allActivities, selection) {
  const list = Array.isArray(allActivities) ? allActivities : [];
  let matched = [];
  let isMultiDay = false;
  let periodLabel = 'Hari / Tanggal';
  let periodValue = '';
  let suggestedFileBase = 'Laporan_Harian_EKinerja';

  if (selection.mode === 'single-activity') {
    matched = list.filter(function (a) {
      return a.id === selection.activityId;
    });
    const act = matched[0] || null;
    isMultiDay = false;
    periodLabel = 'Hari / Tanggal';
    periodValue = act
      ? formatHariTanggalIndo(act.tanggal)
      : (selection.activityDate ? formatHariTanggalIndo(selection.activityDate) : '-');
    const slugSource = act ? (act.rhk || act.output || act.uraian || 'Kegiatan') : 'Kegiatan';
    const shortSlug = sanitizeFilename(slugSource).slice(0, 28);
    suggestedFileBase =
      'Laporan_Kegiatan_' +
      (act && act.tanggal ? act.tanggal : getTodayIso()) +
      (shortSlug ? '_' + shortSlug : '');
  } else if (selection.mode === 'single-day') {
    matched = list.filter(function (a) {
      return a.tanggal === selection.singleDate;
    });
    isMultiDay = false;
    periodLabel = 'Hari / Tanggal';
    periodValue = formatHariTanggalIndo(selection.singleDate);
    suggestedFileBase = 'Laporan_Harian_EKinerja_' + selection.singleDate;
  } else if (selection.mode === 'date-range') {
    const start = selection.startDate <= selection.endDate ? selection.startDate : selection.endDate;
    const end = selection.startDate <= selection.endDate ? selection.endDate : selection.startDate;
    matched = list.filter(function (a) {
      return a.tanggal >= start && a.tanggal <= end;
    });
    isMultiDay = true;
    periodLabel = 'Periode Laporan';
    periodValue =
      start === end
        ? formatHariTanggalIndo(start)
        : formatTanggalIndo(start) + ' s.d. ' + formatTanggalIndo(end);
    suggestedFileBase = 'Rekap_EKinerja_' + start + '_sd_' + end;
  } else {
    matched = list.filter(function (a) {
      return String(a.tanggal || '').indexOf(selection.month) === 0;
    });
    isMultiDay = true;
    periodLabel = 'Periode Bulan';
    periodValue = formatBulanTahun(selection.month);
    suggestedFileBase = 'Rekap_EKinerja_' + selection.month;
  }

  const ordered = matched.slice().sort(function (a, b) {
    if (a.tanggal !== b.tanggal) return String(a.tanggal).localeCompare(String(b.tanggal));
    if (a.waktuMulai !== b.waktuMulai) return String(a.waktuMulai).localeCompare(String(b.waktuMulai));
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });

  let totalMinutes = 0;
  let totalPhotos = 0;
  const dateSet = {};
  ordered.forEach(function (item) {
    totalMinutes += hitungDurasiMenit(item.waktuMulai, item.waktuSelesai);
    totalPhotos += (item.photos && item.photos.length) || 0;
    if (item.tanggal) dateSet[item.tanggal] = true;
  });

  return {
    activities: ordered,
    isMultiDay: isMultiDay,
    periodLabel: periodLabel,
    periodValue: periodValue,
    totalMinutes: totalMinutes,
    totalPhotos: totalPhotos,
    uniqueDatesCount: Object.keys(dateSet).length,
    suggestedFileBase: suggestedFileBase,
  };
}

function getPdfImageDims(dataUrl) {
  return new Promise(function (resolve) {
    const img = new Image();
    img.onload = function () {
      resolve({ width: img.naturalWidth || 100, height: img.naturalHeight || 100 });
    };
    img.onerror = function () {
      resolve({ width: 100, height: 100 });
    };
    img.src = dataUrl;
  });
}

function detectPdfImgFmt(dataUrl) {
  return String(dataUrl || '').indexOf('data:image/png') === 0 ? 'PNG' : 'JPEG';
}

function fitPdfRect(srcW, srcH, maxW, maxH) {
  if (!srcW || !srcH) return { w: maxW, h: maxH };
  const ratio = Math.min(maxW / srcW, maxH / srcH);
  return { w: srcW * ratio, h: srcH * ratio };
}

function renderRotatedImageForPdf(dataUrl, rotateDeg, targetWMm, targetHMm) {
  return new Promise(function (resolve) {
    const deg = Number(rotateDeg) || 0;
    const img = new Image();
    img.onload = function () {
      const natW = img.naturalWidth || 100;
      const natH = img.naturalHeight || 100;
      if (deg === 0) {
        resolve({ dataUrl: dataUrl, width: natW, height: natH });
        return;
      }
      const wRef = Number(targetWMm) > 0 ? Number(targetWMm) : natW;
      const hRef = Number(targetHMm) > 0 ? Number(targetHMm) : natH;
      const maxDim = Math.max(wRef, hRef, 1);
      const pxScale = Math.min(1800 / maxDim, 24);
      const w = Math.max(4, Math.round(wRef * pxScale));
      const h = Math.max(4, Math.round(hRef * pxScale));

      const rad = (deg * Math.PI) / 180;
      const absCos = Math.abs(Math.cos(rad));
      const absSin = Math.abs(Math.sin(rad));
      const newW = Math.ceil(w * absCos + h * absSin);
      const newH = Math.ceil(w * absSin + h * absCos);
      const canvas = document.createElement('canvas');
      canvas.width = newW;
      canvas.height = newH;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, newW, newH);
      ctx.translate(newW / 2, newH / 2);
      ctx.rotate(rad);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      resolve({
        dataUrl: canvas.toDataURL('image/png'),
        width: newW,
        height: newH,
      });
    };
    img.onerror = function () {
      resolve({ dataUrl: dataUrl, width: 100, height: 100 });
    };
    img.src = dataUrl;
  });
}

async function generateOfficialPdf(profile, allActivities, selection) {
  if (!window.jspdf || !window.jspdf.jsPDF) {
    throw new Error('Library jsPDF belum termuat. Periksa koneksi internet Anda.');
  }

  const report = computeFilteredReport(allActivities, selection);
  const pageFormat = profile.paperSize === 'f4' ? [215, 330] : [210, 297];

  const JsPdfCtor = window.jspdf.jsPDF;
  const doc = new JsPdfCtor({
    orientation: 'portrait',
    unit: 'mm',
    format: pageFormat,
    compress: true,
  });

  const font = profile.fontFamily === 'helvetica' ? 'helvetica' : 'times';
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginLeft = 18;
  const marginRight = 16;
  const marginTop = 16;
  const marginBottom = 16;
  const contentWidth = pageWidth - marginLeft - marginRight;

  let cursorY = marginTop;

  // 1. KOP SURAT (Logo Kiri + Pemerintah -> Dinas/OPD -> Unit Kerja/Puskesmas -> Alamat + Logo Kanan)
  const hasLeftLogo = Boolean(profile.logoDataUrl);
  const hasRightLogo = Boolean(profile.logoKananDataUrl);
  const hasKop =
    Boolean(profile.tampilkanKop) &&
    Boolean(
      hasLeftLogo ||
        hasRightLogo ||
        (profile.kopBaris1 && profile.kopBaris1.trim()) ||
        (profile.kopBaris2 && profile.kopBaris2.trim()) ||
        (profile.kopBaris3 && profile.kopBaris3.trim()) ||
        (profile.kopAlamat && profile.kopAlamat.trim())
    );

  if (hasKop) {
    const leftSlot = hasLeftLogo ? 24 : 0;
    const rightSlot = hasRightLogo ? 24 : 0;
    const textCenterX =
      hasLeftLogo && hasRightLogo
        ? pageWidth / 2
        : marginLeft + leftSlot + (contentWidth - leftSlot - rightSlot) / 2;
    const textMaxWidth = contentWidth - leftSlot - rightSlot - (hasLeftLogo || hasRightLogo ? 4 : 0);

    const kopStartY = cursorY;
    let textY = cursorY + 4;
    const hasBaris3 = Boolean(profile.kopBaris3 && profile.kopBaris3.trim());

    if (profile.kopBaris1 && profile.kopBaris1.trim()) {
      doc.setFont(font, 'bold');
      doc.setFontSize(11);
      doc.setTextColor(20, 24, 22);
      const l1 = doc.splitTextToSize(profile.kopBaris1.trim().toUpperCase(), textMaxWidth);
      doc.text(l1, textCenterX, textY, { align: 'center' });
      textY += l1.length * 4.6;
    }

    if (profile.kopBaris2 && profile.kopBaris2.trim()) {
      doc.setFont(font, 'bold');
      doc.setFontSize(hasBaris3 ? 12 : 13.5);
      doc.setTextColor(18, 22, 20);
      const l2 = doc.splitTextToSize(profile.kopBaris2.trim().toUpperCase(), textMaxWidth);
      doc.text(l2, textCenterX, textY, { align: 'center' });
      textY += l2.length * (hasBaris3 ? 4.9 : 5.4);
    }

    if (hasBaris3) {
      doc.setFont(font, 'bold');
      doc.setFontSize(13.5);
      doc.setTextColor(12, 16, 14);
      const l3 = doc.splitTextToSize(profile.kopBaris3.trim().toUpperCase(), textMaxWidth);
      doc.text(l3, textCenterX, textY, { align: 'center' });
      textY += l3.length * 5.4;
    }

    if (profile.kopAlamat && profile.kopAlamat.trim()) {
      doc.setFont(font, 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(65, 72, 69);
      const rawAlamatLines = profile.kopAlamat.trim().split(/\r?\n/);
      rawAlamatLines.forEach(function (rawLine) {
        const cleanLine = rawLine.trim();
        if (!cleanLine) return;
        const wrappedAlamat = doc.splitTextToSize(cleanLine, textMaxWidth);
        doc.text(wrappedAlamat, textCenterX, textY, { align: 'center' });
        textY += wrappedAlamat.length * 3.8;
      });
    }

    const kopHeight = Math.max(textY - kopStartY, hasLeftLogo || hasRightLogo ? 23 : 0);

    if (hasLeftLogo) {
      const dims = await getPdfImageDims(profile.logoDataUrl);
      const fitted = fitPdfRect(dims.width, dims.height, 22, Math.min(25, kopHeight));
      doc.addImage(
        profile.logoDataUrl,
        detectPdfImgFmt(profile.logoDataUrl),
        marginLeft + (22 - fitted.w) / 2,
        kopStartY + Math.max(0, (kopHeight - fitted.h) / 2 - 1),
        fitted.w,
        fitted.h
      );
    }

    if (hasRightLogo) {
      const dimsR = await getPdfImageDims(profile.logoKananDataUrl);
      const fittedR = fitPdfRect(dimsR.width, dimsR.height, 22, Math.min(25, kopHeight));
      const rightSlotX = pageWidth - marginRight - 22;
      doc.addImage(
        profile.logoKananDataUrl,
        detectPdfImgFmt(profile.logoKananDataUrl),
        rightSlotX + (22 - fittedR.w) / 2,
        kopStartY + Math.max(0, (kopHeight - fittedR.h) / 2 - 1),
        fittedR.w,
        fittedR.h
      );
    }

    cursorY = kopStartY + kopHeight + 2;
    doc.setDrawColor(24, 28, 26);
    doc.setLineWidth(0.75);
    doc.line(marginLeft, cursorY, pageWidth - marginRight, cursorY);
    doc.setLineWidth(0.25);
    doc.line(marginLeft, cursorY + 1.1, pageWidth - marginRight, cursorY + 1.1);
    cursorY += 7;
  }

  // 2. JUDUL
  const titleText = String(
    report.isMultiDay
      ? profile.judulLaporanRekap || 'REKAPITULASI LAPORAN KINERJA HARIAN'
      : profile.judulLaporanHarian || 'LAPORAN KINERJA HARIAN'
  ).toUpperCase();

  doc.setFont(font, 'bold');
  doc.setFontSize(13);
  doc.setTextColor(18, 22, 20);
  doc.text(titleText, pageWidth / 2, cursorY, { align: 'center' });
  cursorY += 5.5;

  doc.setFont(font, 'normal');
  doc.setFontSize(10);
  doc.setTextColor(55, 63, 60);
  doc.text(report.periodLabel + ': ' + report.periodValue, pageWidth / 2, cursorY, { align: 'center' });
  cursorY += 8;

  // 3. IDENTITAS PEGAWAI
  const idRows = [
    ['Nama', (profile.nama || '').trim() || '-'],
    ['NIP', (profile.nip || '').trim() || '-'],
  ];
  if (profile.pangkatGolongan && profile.pangkatGolongan.trim()) {
    idRows.push(['Pangkat / Gol.', profile.pangkatGolongan.trim()]);
  }
  idRows.push(['Jabatan', (profile.jabatan || '').trim() || '-']);
  if (profile.unitKerja && profile.unitKerja.trim()) {
    idRows.push(['Unit Kerja', profile.unitKerja.trim()]);
  }
  if (profile.instansi && profile.instansi.trim()) {
    idRows.push(['Instansi', profile.instansi.trim()]);
  }

  doc.setFontSize(10);
  doc.setTextColor(20, 24, 22);
  const labelW = 34;
  const colonX = marginLeft + labelW;
  const valueX = colonX + 3.5;
  const valueMaxW = contentWidth - labelW - 4;

  idRows.forEach(function (pair) {
    doc.setFont(font, 'bold');
    doc.text(pair[0], marginLeft, cursorY);
    doc.setFont(font, 'normal');
    doc.text(':', colonX, cursorY);
    const wrapped = doc.splitTextToSize(pair[1], valueMaxW);
    doc.text(wrapped, valueX, cursorY);
    cursorY += Math.max(5.2, wrapped.length * 4.6);
  });

  cursorY += 3;

  // 4. TABEL KEGIATAN
  const includeRhk = Boolean(profile.tampilkanKolomRhk);
  const headCols = ['No', report.isMultiDay ? 'Tanggal & Waktu' : 'Waktu'];
  if (includeRhk) headCols.push('RHK / Indikator');
  headCols.push('Uraian Kegiatan', 'Output / Hasil', 'Vol.', 'Ket.');

  const bodyRows = report.activities.map(function (item, idx) {
    const timeStr =
      item.waktuMulai && item.waktuSelesai
        ? item.waktuMulai + ' - ' + item.waktuSelesai
        : item.waktuMulai || '-';
    const waktuCell = report.isMultiDay
      ? formatTanggalPendek(item.tanggal) + '\n' + timeStr
      : timeStr;
    const fotoCount = (item.photos && item.photos.length) || 0;
    const fotoNote =
      fotoCount > 0
        ? (item.keterangan ? item.keterangan + '\n' : '') + '(' + fotoCount + ' foto)'
        : item.keterangan || '-';

    const row = [String(idx + 1), waktuCell];
    if (includeRhk) row.push((item.rhk || '').trim() || '-');
    row.push(
      (item.uraian || '').trim() || '-',
      (item.output || '').trim() || '-',
      String(item.kuantitas || 1) + ' ' + String(item.satuan || ''),
      fotoNote
    );
    return row;
  });

  const colStyles = {};
  let ci = 0;
  colStyles[ci++] = { cellWidth: 9, halign: 'center' };
  colStyles[ci++] = { cellWidth: report.isMultiDay ? 24 : 21, halign: 'center' };
  if (includeRhk) colStyles[ci++] = { cellWidth: 28, halign: 'left' };
  colStyles[ci++] = { halign: 'left' };
  colStyles[ci++] = { cellWidth: includeRhk ? 30 : 36, halign: 'left' };
  colStyles[ci++] = { cellWidth: 18, halign: 'center' };
  colStyles[ci++] = { cellWidth: 20, halign: 'left' };

  doc.autoTable({
    startY: cursorY,
    head: [headCols],
    body: bodyRows,
    margin: { top: marginTop, bottom: marginBottom + 6, left: marginLeft, right: marginRight },
    theme: 'grid',
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      font: font,
      fontSize: 9,
      textColor: [22, 26, 24],
      lineColor: [90, 98, 94],
      lineWidth: 0.2,
      cellPadding: { top: 2.4, right: 2.2, bottom: 2.4, left: 2.2 },
      valign: 'top',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [232, 239, 236],
      textColor: [18, 36, 30],
      fontStyle: 'bold',
      halign: 'center',
      valign: 'middle',
      lineColor: [70, 82, 77],
      lineWidth: 0.25,
    },
    columnStyles: colStyles,
  });

  cursorY = (doc.lastAutoTable && doc.lastAutoTable.finalY ? doc.lastAutoTable.finalY : cursorY + 20) + 5;

  const summaryParts = ['Total Kegiatan: ' + report.activities.length];
  if (report.isMultiDay) summaryParts.push('Hari Kerja Tercatat: ' + report.uniqueDatesCount + ' hari');
  if (report.totalMinutes > 0) summaryParts.push('Total Durasi: ' + formatDurasi(report.totalMinutes));
  if (profile.tampilkanLampiranFoto && report.totalPhotos > 0) {
    summaryParts.push('Lampiran Foto: ' + report.totalPhotos + ' dokumentasi');
  }
  doc.setFont(font, 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(70, 78, 74);
  doc.text(summaryParts.join('   |   '), marginLeft, cursorY);
  cursorY += 10;

  // 5. BLOK TANDA TANGAN
  if (profile.tampilkanTtd) {
    if (cursorY + 48 > pageHeight - marginBottom - 4) {
      doc.addPage();
      cursorY = marginTop + 6;
    }

    const leftCenter = marginLeft + contentWidth * 0.24;
    const rightCenter = marginLeft + contentWidth * 0.76;
    const colMaxW = contentWidth * 0.44;

    doc.setFont(font, 'normal');
    doc.setFontSize(10);
    doc.setTextColor(20, 24, 22);

    const tglTtd = formatTanggalIndo(selection.tanggalTandaTangan);
    const tempatTgl = profile.kota && profile.kota.trim() ? profile.kota.trim() + ', ' + tglTtd : tglTtd;

    doc.text('Mengetahui,', leftCenter, cursorY, { align: 'center' });
    doc.text(tempatTgl, rightCenter, cursorY, { align: 'center' });
    cursorY += 5;

    const jabAtasanLines = doc.splitTextToSize((profile.jabatanAtasan || '').trim() || 'Atasan Langsung,', colMaxW);
    const jabPegawaiLines = doc.splitTextToSize('Pegawai yang Melaporkan,', colMaxW);
    doc.text(jabAtasanLines, leftCenter, cursorY, { align: 'center' });
    doc.text(jabPegawaiLines, rightCenter, cursorY, { align: 'center' });

    const linesCount = Math.max(jabAtasanLines.length, jabPegawaiLines.length);
    const ttdStartY = cursorY + linesCount * 4.5 + 1;
    const ttdH = 20;

    const ttdCfg = (selection && selection.ttdLayout) || (profile && profile.ttdLayout) || {};
    const atasanCfg = ttdCfg.atasan || { scale: 1, scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0, rotate: 0 };
    const stempelCfg = ttdCfg.stempel || { scale: 1, scaleX: 1, scaleY: 1, offsetX: -12, offsetY: 0, rotate: 0 };
    const pegawaiCfg = ttdCfg.pegawai || { scale: 1, scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0, rotate: 0 };

    if (profile.ttdAtasanDataUrl) {
      const sx1 = Math.max(0.25, Math.min(4.0, Number(atasanCfg.scaleX || atasanCfg.scale) || 1));
      const sy1 = Math.max(0.25, Math.min(4.0, Number(atasanCfg.scaleY || atasanCfg.scale) || 1));
      const rot1 = Number(atasanCfg.rotate) || 0;
      const baseDims1 = await getPdfImageDims(profile.ttdAtasanDataUrl);
      const baseFit1 = fitPdfRect(baseDims1.width, baseDims1.height, 36, 17);
      const wMm1 = baseFit1.w * sx1;
      const hMm1 = baseFit1.h * sy1;
      const rad1 = (rot1 * Math.PI) / 180;
      const drawnW1 = Math.abs(wMm1 * Math.cos(rad1)) + Math.abs(hMm1 * Math.sin(rad1));
      const drawnH1 = Math.abs(wMm1 * Math.sin(rad1)) + Math.abs(hMm1 * Math.cos(rad1));
      const rotImg1 = await renderRotatedImageForPdf(profile.ttdAtasanDataUrl, rot1, wMm1, hMm1);
      const ox1 = Number(atasanCfg.offsetX) || 0;
      const oy1 = Number(atasanCfg.offsetY) || 0;
      doc.addImage(
        rotImg1.dataUrl,
        detectPdfImgFmt(rotImg1.dataUrl),
        leftCenter - drawnW1 / 2 + ox1,
        ttdStartY + (ttdH - drawnH1) / 2 + oy1,
        drawnW1,
        drawnH1
      );
    }
    if (profile.stempelDataUrl) {
      const sxS = Math.max(0.25, Math.min(4.0, Number(stempelCfg.scaleX || stempelCfg.scale) || 1));
      const syS = Math.max(0.25, Math.min(4.0, Number(stempelCfg.scaleY || stempelCfg.scale) || 1));
      const rotS = Number(stempelCfg.rotate) || 0;
      const baseDimsS = await getPdfImageDims(profile.stempelDataUrl);
      const baseFitS = fitPdfRect(baseDimsS.width, baseDimsS.height, 32, 32);
      const wMmS = baseFitS.w * sxS;
      const hMmS = baseFitS.h * syS;
      const radS = (rotS * Math.PI) / 180;
      const drawnWS = Math.abs(wMmS * Math.cos(radS)) + Math.abs(hMmS * Math.sin(radS));
      const drawnHS = Math.abs(wMmS * Math.sin(radS)) + Math.abs(hMmS * Math.cos(radS));
      const rotImgS = await renderRotatedImageForPdf(profile.stempelDataUrl, rotS, wMmS, hMmS);
      const oxS = stempelCfg.offsetX !== undefined && stempelCfg.offsetX !== null ? Number(stempelCfg.offsetX) || 0 : -12;
      const oyS = Number(stempelCfg.offsetY) || 0;
      doc.addImage(
        rotImgS.dataUrl,
        detectPdfImgFmt(rotImgS.dataUrl),
        leftCenter - drawnWS / 2 + oxS,
        ttdStartY + (ttdH - drawnHS) / 2 + oyS,
        drawnWS,
        drawnHS
      );
    }
    if (profile.ttdPegawaiDataUrl) {
      const sx2 = Math.max(0.25, Math.min(4.0, Number(pegawaiCfg.scaleX || pegawaiCfg.scale) || 1));
      const sy2 = Math.max(0.25, Math.min(4.0, Number(pegawaiCfg.scaleY || pegawaiCfg.scale) || 1));
      const rot2 = Number(pegawaiCfg.rotate) || 0;
      const baseDims2 = await getPdfImageDims(profile.ttdPegawaiDataUrl);
      const baseFit2 = fitPdfRect(baseDims2.width, baseDims2.height, 36, 17);
      const wMm2 = baseFit2.w * sx2;
      const hMm2 = baseFit2.h * sy2;
      const rad2 = (rot2 * Math.PI) / 180;
      const drawnW2 = Math.abs(wMm2 * Math.cos(rad2)) + Math.abs(hMm2 * Math.sin(rad2));
      const drawnH2 = Math.abs(wMm2 * Math.sin(rad2)) + Math.abs(hMm2 * Math.cos(rad2));
      const rotImg2 = await renderRotatedImageForPdf(profile.ttdPegawaiDataUrl, rot2, wMm2, hMm2);
      const ox2 = Number(pegawaiCfg.offsetX) || 0;
      const oy2 = Number(pegawaiCfg.offsetY) || 0;
      doc.addImage(
        rotImg2.dataUrl,
        detectPdfImgFmt(rotImg2.dataUrl),
        rightCenter - drawnW2 / 2 + ox2,
        ttdStartY + (ttdH - drawnH2) / 2 + oy2,
        drawnW2,
        drawnH2
      );
    }

    const nameY = ttdStartY + ttdH + 4;
    const namaAtasan = (profile.namaAtasan || '').trim() || '........................................';
    const namaPegawai = (profile.nama || '').trim() || '........................................';

    doc.setFont(font, 'bold');
    doc.setFontSize(10);
    doc.text(namaAtasan, leftCenter, nameY, { align: 'center' });
    doc.text(namaPegawai, rightCenter, nameY, { align: 'center' });

    const wAtasan = Math.min(colMaxW, doc.getTextWidth(namaAtasan));
    const wPegawai = Math.min(colMaxW, doc.getTextWidth(namaPegawai));
    doc.setDrawColor(30, 34, 32);
    doc.setLineWidth(0.25);
    doc.line(leftCenter - wAtasan / 2, nameY + 1, leftCenter + wAtasan / 2, nameY + 1);
    doc.line(rightCenter - wPegawai / 2, nameY + 1, rightCenter + wPegawai / 2, nameY + 1);

    doc.setFont(font, 'normal');
    doc.setFontSize(9.5);
    doc.text((profile.nipAtasan || '').trim() ? 'NIP. ' + profile.nipAtasan.trim() : 'NIP. -', leftCenter, nameY + 5.2, { align: 'center' });
    doc.text((profile.nip || '').trim() ? 'NIP. ' + profile.nip.trim() : 'NIP. -', rightCenter, nameY + 5.2, { align: 'center' });
  }

  // 6. LAMPIRAN FOTO
  const allPhotos = [];
  if (profile.tampilkanLampiranFoto) {
    report.activities.forEach(function (act, idx) {
      (act.photos || []).forEach(function (ph) {
        allPhotos.push({
          activityIndex: idx + 1,
          activityDate: act.tanggal,
          activityUraian: act.uraian,
          photo: ph,
        });
      });
    });
  }

  if (allPhotos.length > 0) {
    doc.addPage();
    let photoY = marginTop;

    const drawHeader = function (isCont) {
      doc.setFont(font, 'bold');
      doc.setFontSize(12);
      doc.setTextColor(18, 22, 20);
      doc.text(
        isCont ? 'LAMPIRAN DOKUMENTASI KEGIATAN (LANJUTAN)' : 'LAMPIRAN DOKUMENTASI KEGIATAN',
        pageWidth / 2,
        photoY,
        { align: 'center' }
      );
      photoY += 5;
      doc.setFont(font, 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(65, 72, 69);
      doc.text(report.periodLabel + ': ' + report.periodValue, pageWidth / 2, photoY, { align: 'center' });
      photoY += 4;
      doc.setDrawColor(160, 168, 164);
      doc.setLineWidth(0.25);
      doc.line(marginLeft, photoY, pageWidth - marginRight, photoY);
      photoY += 6;
    };

    drawHeader(false);

    const layoutPref = (selection && selection.photoLayout) || 'auto';
    const effectiveLayout =
      layoutPref === 'full' || layoutPref === 'medium' || layoutPref === 'compact'
        ? layoutPref
        : allPhotos.length === 1
          ? 'full'
          : 'medium';

    const cols = effectiveLayout === 'full' ? 1 : 2;
    const colGap = cols === 1 ? 0 : 6;
    const cardW = cols === 1 ? contentWidth : (contentWidth - colGap) / 2;
    const cardPad = effectiveLayout === 'full' ? 3.5 : 2.8;
    const captionBlockH = effectiveLayout === 'full' ? 18 : 20;
    const innerW = cardW - cardPad * 2;
    // Maximum height available on a fresh page (header ~17mm + bottom margin + footer)
    const maxPageImgH = pageHeight - marginTop - marginBottom - 26 - captionBlockH - cardPad * 2;
    const maxSlotH =
      effectiveLayout === 'full'
        ? maxPageImgH
        : effectiveLayout === 'compact'
          ? Math.min(maxPageImgH, 85)
          : Math.min(maxPageImgH, 145);

    for (let i = 0; i < allPhotos.length; i += cols) {
      const rowItems = allPhotos.slice(i, i + cols);
      const rowPrepared = [];
      let rowImgH = 0;
      for (let rIdx = 0; rIdx < rowItems.length; rIdx++) {
        const it = rowItems[rIdx];
        const dims =
          it.photo.width && it.photo.height
            ? { width: it.photo.width, height: it.photo.height }
            : await getPdfImageDims(it.photo.dataUrl);
        const fitted = fitPdfRect(dims.width, dims.height, innerW, maxSlotH);
        rowPrepared.push({ item: it, fitted: fitted });
        if (fitted.h > rowImgH) rowImgH = fitted.h;
      }

      const cardTotalH = rowImgH + cardPad * 2 + captionBlockH;
      if (photoY + cardTotalH > pageHeight - marginBottom - 6) {
        doc.addPage();
        photoY = marginTop;
        drawHeader(true);
      }

      for (let col = 0; col < rowPrepared.length; col++) {
        const prep = rowPrepared[col];
        const item = prep.item;
        const fitted = prep.fitted;
        const cardX = marginLeft + col * (cardW + colGap);
        const itemCardH = cols === 1 ? fitted.h + cardPad * 2 + captionBlockH : cardTotalH;

        doc.setDrawColor(195, 202, 199);
        doc.setFillColor(255, 255, 255);
        doc.setLineWidth(0.25);
        doc.roundedRect(cardX, photoY, cardW, itemCardH, 1.5, 1.5, 'FD');

        const innerX = cardX + cardPad;
        const innerY = photoY + cardPad;
        const imgBoxDrawH = cols === 1 ? fitted.h : rowImgH;

        doc.addImage(
          item.photo.dataUrl,
          detectPdfImgFmt(item.photo.dataUrl),
          innerX + (innerW - fitted.w) / 2,
          innerY + (imgBoxDrawH - fitted.h) / 2,
          fitted.w,
          fitted.h
        );

        const capY = innerY + imgBoxDrawH + 4.8;
        doc.setFont(font, 'bold');
        doc.setFontSize(effectiveLayout === 'full' ? 9 : 8.2);
        doc.setTextColor(25, 82, 66);
        doc.text('Kegiatan #' + item.activityIndex + ' • ' + formatTanggalPendek(item.activityDate), innerX, capY);

        doc.setFont(font, 'normal');
        doc.setFontSize(effectiveLayout === 'full' ? 9 : 8.3);
        doc.setTextColor(35, 40, 38);
        const rawCap = (item.photo.caption || '').trim() || (item.activityUraian || '').trim() || 'Dokumentasi kegiatan';
        doc.text(doc.splitTextToSize(rawCap, innerW).slice(0, 3), innerX, capY + 4.4);
      }
      photoY += cardTotalH + 5;
    }
  }

  // 7. NOMOR HALAMAN
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont(font, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(115, 122, 118);
    const fy = pageHeight - 8;
    doc.text('Data Dukung E-Kinerja', marginLeft, fy);
    doc.text('Halaman ' + p + ' dari ' + totalPages, pageWidth - marginRight, fy, { align: 'right' });
  }

  const nameSlug = profile.nama && profile.nama.trim() ? '_' + sanitizeFilename(profile.nama) : '';
  const fileName = report.suggestedFileBase + nameSlug + '.pdf';
  const buf = doc.output('arraybuffer');
  const sizeKb = Math.max(1, Math.round(buf.byteLength / 1024));

  doc.save(fileName);
  return { fileName: fileName, sizeKb: sizeKb, pageCount: totalPages };
}
