import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Divider from '@mui/material/Divider';
import ListItemIcon from '@mui/material/ListItemIcon';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Typography from '@mui/material/Typography';
import { styled, useTheme } from '@mui/material/styles';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { applyThemeMode } from '../theme';
import { BookIcon, LogoutIcon, MoonIcon, Menu2Icon, SunIcon, XIcon } from '../components/icons';
import type { User } from '../api/auth';
import { ServerStatus } from '../components/ServerStatus';

const StyledHeader = styled('header')(({ theme }) => ({
  position: 'sticky',
  top: 0,
  zIndex: 90,
  height: theme.palette.header.height,
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '0 40px',
  background: theme.palette.header.background,
  backdropFilter: theme.palette.header.blur,
  WebkitBackdropFilter: theme.palette.header.blur,
  borderBottom: `1px solid ${theme.palette.header.border}`,
  [theme.breakpoints.down('md')]: { padding: '0 16px' },
  '@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))': {
    background: theme.palette.header.backgroundOpaque,
  },
}));

// 36px with a mouse; 44px on small screens and touch devices.
const IconButton = styled(ButtonBase)(({ theme }) => ({
  width: 36,
  height: 36,
  borderRadius: 8,
  color: theme.palette.header.text,
  transition: 'background-color .15s ease',
  '&:hover': { backgroundColor: theme.palette.sidebar.hoverBackground },
  // The ring uses the header text colour, so it is as visible as the icon in both themes.
  '&:focus-visible': { outline: `2px solid ${theme.palette.header.text}`, outlineOffset: 2 },
  '& svg': { width: 16, height: 16 },
  [theme.breakpoints.down('md')]: { width: 44, height: 44 },
  '@media (pointer: coarse)': { width: 44, height: 44 },
}));

interface HeaderProps {
  user: User;
  navId: string;
  navOpen: boolean;
  onMenu: () => void;
  onLogout: () => void;
}

function Avatar({ name }: { name: string }) {
  return (
    <Box
      aria-hidden='true'
      sx={(t) => ({
        width: 32,
        height: 32,
        flexShrink: 0,
        borderRadius: '12px',
        display: 'grid',
        placeItems: 'center',
        fontSize: 13,
        fontWeight: 700,
        backgroundColor: t.palette.crystalline['color-user-bg'],
        color: t.palette.text.secondary,
      })}
    >
      {name.charAt(0).toUpperCase()}
    </Box>
  );
}

export function Header({ user, navId, navOpen, onMenu, onLogout }: HeaderProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const name = user.full_name || user.email;
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const closeMenu = () => setMenuAnchor(null);

  return (
    <StyledHeader>
      <IconButton
        aria-label='Open navigation'
        aria-controls={navId}
        aria-expanded={navOpen}
        onClick={onMenu}
        sx={{ display: { xs: 'inline-flex', md: 'none' }, '& svg': { width: 20, height: 20 } }}
      >
        {navOpen ? <XIcon /> : <Menu2Icon />}
      </IconButton>
      <Box sx={{ flex: 1 }} />
      <ServerStatus />
      <IconButton
        aria-label='Dark theme'
        aria-pressed={isDark}
        title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        onClick={() => applyThemeMode(isDark ? 'light' : 'dark')}
        sx={{
          '& svg': { transition: 'transform .2s ease' },
          '&:active svg': { transform: 'rotate(-30deg)' },
        }}
      >
        {isDark ? <SunIcon /> : <MoonIcon />}
      </IconButton>
      <ButtonBase
        aria-label={`Account menu for ${name}`}
        aria-haspopup='menu'
        aria-expanded={Boolean(menuAnchor)}
        aria-controls={menuAnchor ? 'account-menu' : undefined}
        onClick={(event) => setMenuAnchor(event.currentTarget)}
        sx={(t) => ({
          ml: 1,
          gap: 1,
          p: '4px 8px 4px 4px',
          borderRadius: '12px',
          color: t.palette.header.text,
          transition: 'background-color .15s ease',
          '&:hover': { backgroundColor: t.palette.sidebar.hoverBackground },
          '&:focus-visible': { outline: `2px solid ${t.palette.header.text}`, outlineOffset: 2 },
          '@media (pointer: coarse)': { minHeight: 44 },
        })}
      >
        <Avatar name={name} />
        <Typography
          component='span'
          sx={{ fontSize: 13, display: { xs: 'none', sm: 'block' }, maxWidth: 200 }}
          noWrap
        >
          {name}
        </Typography>
      </ButtonBase>
      <Menu
        id='account-menu'
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={closeMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { minWidth: 240, mt: 1 } } }}
      >
        <Box sx={{ px: 2, py: 1.5 }}>
          <Typography sx={{ fontWeight: 600 }} noWrap>
            {name}
          </Typography>
          {user.full_name && (
            <Typography variant='body2' color='text.secondary' noWrap>
              {user.email}
            </Typography>
          )}
        </Box>
        <Divider />
        <MenuItem component={Link} to='/about' onClick={closeMenu}>
          <ListItemIcon sx={{ '& svg': { width: 18, height: 18 } }}>
            <BookIcon />
          </ListItemIcon>
          About and tutorials
        </MenuItem>
        <MenuItem
          onClick={() => {
            closeMenu();
            onLogout();
          }}
        >
          <ListItemIcon sx={{ '& svg': { width: 18, height: 18 } }}>
            <LogoutIcon />
          </ListItemIcon>
          Sign out
        </MenuItem>
      </Menu>
    </StyledHeader>
  );
}
