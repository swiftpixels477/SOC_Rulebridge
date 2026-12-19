import Box from '@mui/material/Box';

export function Footer() {
  return (
    <Box
      component='footer'
      sx={(t) => ({
        minHeight: 55,
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 1,
        px: { xs: 2, md: 5 },
        fontSize: 13,
        color: t.palette.text.secondary,
        backgroundColor: t.palette.sidebar.background,
        borderTop: `1px solid ${t.palette.divider}`,
      })}
    >
      <Box component='span' sx={{ flex: 1 }}>
        {'\u00A9'} Bureau Veritas {new Date().getFullYear()}
      </Box>
      <Box component='span'>RuleBridge {'\u00b7'} detection rules for the SOC lab</Box>
    </Box>
  );
}
