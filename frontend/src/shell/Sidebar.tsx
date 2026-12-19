import Box from '@mui/material/Box';
import Drawer from '@mui/material/Drawer';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import type { ReactNode } from 'react';
import { Logo } from '../components/Logo';
import { NAV_ID, type NavSection } from './nav';

export interface RenderLinkProps {
  href: string;
  children: ReactNode;
  onNavigate: () => void;
  current: boolean;
}

interface SidebarProps {
  nav: NavSection[];
  activeKey: string;
  open: boolean;
  onClose: () => void;
  renderLink: (props: RenderLinkProps) => ReactNode;
}

function headingId(label: string): string {
  return `nav-heading-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

export function Sidebar({ nav, activeKey, open, onClose, renderLink }: SidebarProps) {
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'), { noSsr: true });

  return (
    <Drawer
      variant={isDesktop ? 'permanent' : 'temporary'}
      open={isDesktop ? true : open}
      onClose={onClose}
      ModalProps={{ keepMounted: true }}
      sx={(t) => ({
        width: t.palette.sidebar.width,
        flexShrink: 0,
        '& .MuiDrawer-paper': {
          width: t.palette.sidebar.width,
          boxSizing: 'border-box',
          backgroundColor: t.palette.sidebar.background,
          backgroundImage: 'none',
          borderRight: `1px solid ${t.palette.sidebar.divider}`,
          zIndex: isDesktop ? 100 : undefined,
          '&::-webkit-scrollbar': { width: 4 },
          '&::-webkit-scrollbar-thumb': { backgroundColor: t.palette.sidebar.scrollbarThumb },
        },
      })}
    >
      <Box
        component='nav'
        id={NAV_ID}
        aria-label='Main'
        sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}
      >
        <Box sx={{ p: '24px 24px 8px' }}>
          {/* The logo is wide, so it gets a wide tile. The name beside it is written out, so alt is empty. */}
          <Box sx={{ width: 176, height: 48, '& img': { objectPosition: 'left center' } }}>
            <Logo alt='' />
          </Box>
          <Typography
            sx={(t) => ({
              mt: 1.5,
              fontSize: 17,
              fontWeight: 900,
              letterSpacing: '-0.45px',
              lineHeight: 1.1,
              color: t.palette.sidebar.textActive,
            })}
          >
            RuleBridge
          </Typography>
          <Typography
            sx={(t) => ({
              fontSize: 12,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '1.5px',
              color: t.palette.sidebar.textSection,
            })}
          >
            Detection rules
          </Typography>
        </Box>
        {nav.map((section) => (
          <Box key={section.label}>
            <Typography
              id={headingId(section.label)}
              variant='overline'
              sx={(t) => ({
                display: 'block',
                p: '20px 24px 8px',
                fontSize: 12,
                color: t.palette.sidebar.textSection,
              })}
            >
              {section.label}
            </Typography>
            <Box
              component='ul'
              aria-labelledby={headingId(section.label)}
              sx={{ listStyle: 'none', m: 0, p: 0 }}
            >
              {section.items.map((item) => {
                const current = item.key === activeKey;
                return (
                  <li key={item.key}>
                    {renderLink({
                      href: item.href,
                      onNavigate: onClose,
                      current,
                      children: (
                        <Box
                          sx={(t) => ({
                            position: 'relative',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1.5,
                            m: '2px 12px',
                            p: '10px 12px',
                            borderRadius: '8px',
                            fontSize: 14,
                            fontWeight: current ? 600 : 500,
                            color: current
                              ? t.palette.sidebar.textActive
                              : t.palette.sidebar.textInactive,
                            backgroundColor: current
                              ? t.palette.sidebar.activeBackground
                              : 'transparent',
                            transition: 'background-color .15s ease, transform .15s ease',
                            '&:hover': {
                              backgroundColor: current
                                ? t.palette.sidebar.activeBackground
                                : t.palette.sidebar.hoverBackground,
                              transform: current ? 'none' : 'translateX(2px)',
                            },
                            '& svg': { width: 20, height: 20 },
                            // The active page gets a 3px edge, so it is not shown by colour alone.
                            '&::before': {
                              content: '""',
                              position: 'absolute',
                              left: 0,
                              top: 8,
                              bottom: 8,
                              width: 3,
                              borderRadius: '0 3px 3px 0',
                              backgroundColor: current
                                ? t.palette.sidebar.textActive
                                : 'transparent',
                            },
                            // Windows High Contrast drops backgrounds; keep the active edge visible.
                            '@media (forced-colors: active)': {
                              outline: current ? '2px solid Highlight' : 'none',
                            },
                          })}
                        >
                          {item.icon}
                          {item.label}
                        </Box>
                      ),
                    })}
                  </li>
                );
              })}
            </Box>
          </Box>
        ))}
      </Box>
    </Drawer>
  );
}
