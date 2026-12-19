import Box from '@mui/material/Box';

// Official logos, used as shipped. Light and dark both stay in the DOM; CSS picks one.
// Pass alt='' where the brand name is already written next to the logo.
export function Logo({ alt = 'Bureau Veritas' }: { alt?: string }) {
  return (
    <>
      <Box
        component='img'
        className='logo-light'
        src='/brand/bureauveritas_logo_light.png'
        alt={alt}
        sx={{ width: '100%', height: '100%', objectFit: 'contain' }}
      />
      <Box
        component='img'
        className='logo-dark'
        src='/brand/bureauveritas_logo_dark.png'
        alt={alt}
        sx={{ width: '100%', height: '100%', objectFit: 'contain' }}
      />
    </>
  );
}
