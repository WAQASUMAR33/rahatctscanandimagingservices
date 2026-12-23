'use client';

import React, { useEffect, useState } from 'react';
import { Box, Typography } from '@mui/material';
import RichTextDisplay from '@/components/RichTextDisplay';
import { stripHtmlToText } from '@/lib/utils/richText';
import { buildReportProcedureTitle, formatReportDate, resolveReportScanDate } from '@/lib/pdf/radiologyReportPdf';
import { buildPublicReportUrl, generateQrDataUrl } from '@/lib/utils/qrCode';

/**
 * Official A4 Radiology Diagnostic Report Preview matching the A4 PDF report 1-to-1.
 * Pulls live hospital branding from Admin Branding Settings.
 */
export default function PrintableRadiologyReport({ branding = {}, report = {}, paragraphMode = true }) {
  const hospitalName = (branding.hospital_name || 'Rahat CT Scan & Imaging Services').trim();
  const phones = [branding.phone_primary, branding.phone_secondary].filter(Boolean).join('  |  ');
  const emailWeb = [branding.email, branding.website].filter(Boolean).join('  |  ');
  const contactLine = [
    phones ? `Ph: ${phones}` : '',
    emailWeb,
    branding.registration_no ? `Reg: ${branding.registration_no}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const reportTimestamp = formatReportDate(report.finalized_at || report.updated_at || report.created_at);
  const scanTimestamp = formatReportDate(resolveReportScanDate(report));
  const printTimestamp = formatReportDate(new Date());
  const procedureTitle = buildReportProcedureTitle(report);
  const historyContent = stripHtmlToText(report.clinical_indication)
    ? report.clinical_indication
    : report.clinical_history || '';
  const radiologistName = report.radiologist_name || 'Consultant Radiologist';
  const qual = report.radiologist_department ? ` (${report.radiologist_department})` : '';
  const guardianDisplay = report.guardian_name
    ? `${report.guardian_relation ? `${report.guardian_relation} ` : ''}${String(report.guardian_name).trim().toUpperCase()}`
    : '—';

  const qrUrl = buildPublicReportUrl(report);
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    if (!qrUrl) {
      setQrDataUrl('');
      return undefined;
    }
    generateQrDataUrl(qrUrl, 200).then((url) => {
      if (active && url) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [qrUrl]);

  return (
    <Box
      sx={{
        bgcolor: '#ffffff',
        color: '#000000',
        border: '1px solid #cbd5e1',
        boxShadow: '0 2px 10px rgba(15, 23, 42, 0.08)',
        borderRadius: 0,
        width: '100%',
        maxWidth: '210mm',
        mx: 'auto',
        boxSizing: 'border-box',
        p: { xs: 2, sm: '12mm' },
        minHeight: { xs: 'auto', sm: '297mm' },
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        overflowWrap: 'anywhere',
        wordBreak: 'break-word',
        fontFamily: '"Inter", "Helvetica", "Arial", sans-serif',
      }}
    >
      {/* Upper Main Clinical Body */}
      <Box>
        {/* 1. Official Hospital Branding Header */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: branding.logo_url ? '132px 1fr 118px' : '1fr 118px' },
            alignItems: 'center',
            gap: 1.5,
            pb: 1.4,
            borderBottom: '2px solid #000000',
          }}
        >
          {branding.logo_url && (
            <Box sx={{ display: 'flex', justifyContent: { xs: 'center', sm: 'flex-start' } }}>
              <Box
                component="img"
                src={branding.logo_url}
                alt={hospitalName}
                sx={{ height: 92, maxWidth: 132, objectFit: 'contain' }}
              />
            </Box>
          )}

          <Box sx={{ textAlign: 'center', px: 0.5 }}>
            <Typography
              sx={{
                fontWeight: 800,
                fontSize: { xs: '0.94rem', sm: '1.06rem' },
                textTransform: 'uppercase',
                letterSpacing: '0.02em',
                color: '#000000',
                lineHeight: 1.2,
              }}
            >
              {hospitalName}
            </Typography>
            {branding.tagline && (
              <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a', mt: 0.25 }}>
                {branding.tagline}
              </Typography>
            )}
            {branding.address && (
              <Typography sx={{ fontSize: '0.72rem', color: '#1e293b', mt: 0.2 }}>
                {branding.address}
              </Typography>
            )}
            {contactLine && (
              <Typography sx={{ fontSize: '0.7rem', color: '#334155', mt: 0.15 }}>
                {contactLine}
              </Typography>
            )}
          </Box>

          {/* Right Clinical Report Stamp */}
          <Box
            sx={{
              border: '1px solid #1e293b',
              textAlign: 'center',
              justifySelf: { xs: 'center', sm: 'end' },
              width: 118,
            }}
          >
            <Box sx={{ bgcolor: '#f1f5f9', borderBottom: '1px solid #1e293b', py: 0.25 }}>
              <Typography sx={{ fontSize: '0.6rem', fontWeight: 800, letterSpacing: '0.05em' }}>
                RADIOLOGY REPORT
              </Typography>
            </Box>
            <Box sx={{ px: 0.6, py: 0.5 }}>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, lineHeight: 1.25 }}>
                {report.report_id || 'RPT-2026-0001'}
              </Typography>
              <Typography sx={{ fontSize: '0.62rem', color: '#475569', lineHeight: 1.25 }}>
                {report.order_id || 'ORD-2026-0001'}
              </Typography>
              <Typography sx={{ fontSize: '0.62rem', fontWeight: 800, color: '#0b5574', mt: 0.2 }}>
                {String(report.status || 'Finalized').toUpperCase()}
              </Typography>
            </Box>
          </Box>
        </Box>

        {/* 2. Patient Information Section */}
        <Box sx={{ pt: 1.6, pb: 1.6, borderBottom: '2px solid #000000' }}>
          <Typography sx={{ fontWeight: 700, fontSize: '0.9rem', mb: 1, color: '#000000' }}>
            Patient Information:
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
              columnGap: 3,
              rowGap: 0.45,
              fontSize: '0.8rem',
              lineHeight: 1.4,
            }}
          >
            <Box sx={{ display: 'grid', gridTemplateColumns: '142px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>Patient ID:</Box>
              <Box sx={{ fontWeight: 700 }}>{report.patient_id || '—'}</Box>
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: '105px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>Gender:</Box>
              <Box>{report.gender || '—'}</Box>
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: '142px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>Name:</Box>
              <Box sx={{ fontWeight: 700, textTransform: 'uppercase' }}>{report.patient_name || '—'}</Box>
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: '105px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>Age:</Box>
              <Box>{report.age ? `${report.age} Years` : '—'}</Box>
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: '142px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>Father/Husband Name:</Box>
              <Box>{guardianDisplay}</Box>
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: '105px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>Order #:</Box>
              <Box>{report.order_id || '—'}</Box>
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: '142px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>CNIC / ID:</Box>
              <Box>{report.cnic_or_id || '—'}</Box>
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: '105px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>Accession #:</Box>
              <Box>{report.accession_number || '—'}</Box>
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: '142px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>Contact Number:</Box>
              <Box>{report.phone || '—'}</Box>
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: '105px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>Report ID:</Box>
              <Box>{report.report_id || '—'}</Box>
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: '142px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>Address:</Box>
              <Box>{report.address || '—'}</Box>
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: '105px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>Scan Date:</Box>
              <Box>{scanTimestamp}</Box>
            </Box>

            <Box sx={{ display: { xs: 'none', sm: 'block' } }} />
            <Box sx={{ display: 'grid', gridTemplateColumns: '105px 1fr', gap: 0.75 }}>
              <Box sx={{ color: '#1e293b' }}>Printing Date:</Box>
              <Box>{printTimestamp}</Box>
            </Box>
          </Box>
        </Box>

        {/* 3. Bold Uppercase Procedure / Test Heading */}
        <Typography
          sx={{
            fontWeight: 800,
            fontSize: '0.88rem',
            letterSpacing: '0.01em',
            color: '#000000',
            mt: 1.8,
            mb: 1.8,
          }}
        >
          {procedureTitle}
        </Typography>

        {/* 4. History */}
        {stripHtmlToText(historyContent) && (
          <Box sx={{ mb: 1.8 }}>
            <Typography sx={{ fontWeight: 700, fontSize: '0.88rem', color: '#000000', mb: 0.4 }}>
              History:
            </Typography>
            <Box sx={{ pl: 1.5 }}>
              <RichTextDisplay content={historyContent} paragraphMode={paragraphMode} sx={{ mb: 0, fontSize: '0.82rem', color: '#000000' }} />
            </Box>
          </Box>
        )}

        {/* 5. Result (Timestamp): Technique + Findings */}
        <Box sx={{ mb: 1.8 }}>
          <Typography sx={{ fontWeight: 700, fontSize: '0.88rem', color: '#000000', mb: 0.5 }}>
            Result ({reportTimestamp}):
          </Typography>
          <Box sx={{ pl: 1.5 }}>
            {stripHtmlToText(report.technique) && (
              <Typography
                sx={{
                  fontSize: '0.82rem',
                  color: '#000000',
                  mb: 0.8,
                  lineHeight: 1.55,
                  ...(paragraphMode ? { textAlign: 'justify', textJustify: 'inter-word' } : {}),
                }}
              >
                Technique: {stripHtmlToText(report.technique).replace(/^technique\s*:\s*/i, '')}
              </Typography>
            )}
            <Typography sx={{ fontSize: '0.82rem', color: '#000000', mb: 0.6 }}>
              Findings:
            </Typography>
            <RichTextDisplay content={report.findings} paragraphMode={paragraphMode} sx={{ mb: 0, fontSize: '0.82rem', color: '#000000' }} />
          </Box>
        </Box>

        {/* 6. Impression (Timestamp) */}
        <Box sx={{ mb: 1.8 }}>
          <Typography sx={{ fontWeight: 700, fontSize: '0.88rem', color: '#000000', mb: 0.5 }}>
            Impression ({reportTimestamp}):
          </Typography>
          <Box sx={{ pl: 1.5 }}>
            <RichTextDisplay content={report.impression} paragraphMode={paragraphMode} sx={{ mb: 0, fontSize: '0.82rem', color: '#000000' }} />
          </Box>
        </Box>

        {/* 7. Recommendations (when present) */}
        {stripHtmlToText(report.recommendations) && (
          <Box sx={{ mb: 1.8 }}>
            <Typography sx={{ fontWeight: 700, fontSize: '0.88rem', color: '#000000', mb: 0.5 }}>
              Recommendations:
            </Typography>
            <Box sx={{ pl: 1.5 }}>
              <RichTextDisplay content={report.recommendations} paragraphMode={paragraphMode} sx={{ mb: 0, fontSize: '0.82rem', color: '#000000' }} />
            </Box>
          </Box>
        )}
      </Box>

      {/* 8. Pinned Bottom Electronic Signature, Compact Clinical Notes Paragraph, Verification QR & Page Counter Footer */}
      <Box sx={{ mt: 2.5 }}>
        <Box
          sx={{
            borderTop: '1.5px solid #000000',
            pt: 0.8,
            pb: 1,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 2,
          }}
        >
          <Box sx={{ flex: 1 }}>
            <Typography sx={{ fontSize: '0.76rem', fontWeight: 700, color: '#000000', mb: 0.45 }}>
              Electronically Signed and Verified by Consultant, RADIOLOGIST {radiologistName}
              {qual}
            </Typography>
            <Typography sx={{ fontSize: '0.71rem', color: '#1e293b', lineHeight: 1.42 }}>
              <Box component="span" sx={{ fontWeight: 700, color: '#0f172a' }}>
                Clinical Notes:{' '}
              </Box>
              Findings are based on the current examination and are subject to its inherent limitations. Clinical
              correlation is advised. Repeat or additional imaging may be performed if clinically indicated. This report
              is intended for treatment purposes only and is not valid for medico-legal purposes.
            </Typography>
          </Box>

          {qrDataUrl && (
            <Box
              component="a"
              href={qrUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Scan or click to verify official report online"
              sx={{
                textDecoration: 'none',
                border: '1px solid #0b5574',
                bgcolor: '#ffffff',
                p: 0.45,
                textAlign: 'center',
                flexShrink: 0,
                width: 82,
              }}
            >
              <Box
                component="img"
                src={qrDataUrl}
                alt="Verify official radiology report"
                sx={{ width: 70, height: 70, display: 'block', mx: 'auto' }}
              />
              <Typography sx={{ fontSize: '0.52rem', fontWeight: 800, color: '#0b5574', letterSpacing: '0.03em', mt: 0.2 }}>
                SCAN TO VERIFY
              </Typography>
            </Box>
          )}
        </Box>
        <Box sx={{ borderTop: '1.5px solid #000000', pt: 0.5, textAlign: 'center' }}>
          <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, color: '#000000' }}>
            1 of 1
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}
