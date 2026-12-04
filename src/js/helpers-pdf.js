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
    periodValue = act ? formatHariTanggalIndo(act.tanggal) : '-';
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

    if (profile.ttdAtasanDataUrl) {
      const d1 = await getPdfImageDims(profile.ttdAtasanDataUrl);
      const f1 = fitPdfRect(d1.width, d1.height, 36, 17);
      doc.addImage(
        profile.ttdAtasanDataUrl,
        detectPdfImgFmt(profile.ttdAtasanDataUrl),
        leftCenter - f1.w / 2,
        ttdStartY + (ttdH - f1.h) / 2,
        f1.w,
        f1.h
      );
    }
    if (profile.ttdPegawaiDataUrl) {
      const d2 = await getPdfImageDims(profile.ttdPegawaiDataUrl);
      const f2 = fitPdfRect(d2.width, d2.height, 36, 17);
      doc.addImage(
        profile.ttdPegawaiDataUrl,
        detectPdfImgFmt(profile.ttdPegawaiDataUrl),
        rightCenter - f2.w / 2,
        ttdStartY + (ttdH - f2.h) / 2,
        f2.w,
        f2.h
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
    const imgBoxH = effectiveLayout === 'full' ? 112 : effectiveLayout === 'compact' ? 44 : 62;
    const cardPad = effectiveLayout === 'full' ? 4 : 3;
    const captionBlockH = effectiveLayout === 'full' ? 20 : 22;
    const cardTotalH = imgBoxH + captionBlockH;

    for (let i = 0; i < allPhotos.length; i += cols) {
      if (photoY + cardTotalH > pageHeight - marginBottom - 6) {
        doc.addPage();
        photoY = marginTop;
        drawHeader(true);
      }

      const rowItems = allPhotos.slice(i, i + cols);
      for (let col = 0; col < rowItems.length; col++) {
        const item = rowItems[col];
        const cardX = marginLeft + col * (cardW + colGap);

        doc.setDrawColor(185, 192, 189);
        doc.setFillColor(250, 250, 248);
        doc.setLineWidth(0.25);
        doc.roundedRect(cardX, photoY, cardW, cardTotalH, 1.5, 1.5, 'FD');

        const innerX = cardX + cardPad;
        const innerY = photoY + cardPad;
        const innerW = cardW - cardPad * 2;
        const innerH = imgBoxH - cardPad;

        doc.setFillColor(240, 242, 240);
        doc.rect(innerX, innerY, innerW, innerH, 'F');

        const dims =
          item.photo.width && item.photo.height
            ? { width: item.photo.width, height: item.photo.height }
            : await getPdfImageDims(item.photo.dataUrl);
        const fitted = fitPdfRect(dims.width, dims.height, innerW, innerH);
        doc.addImage(
          item.photo.dataUrl,
          detectPdfImgFmt(item.photo.dataUrl),
          innerX + (innerW - fitted.w) / 2,
          innerY + (innerH - fitted.h) / 2,
          fitted.w,
          fitted.h
        );

        const capY = innerY + innerH + 4.8;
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
      photoY += cardTotalH + 6;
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
