import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import Navigation from '../app/components/Navigation'
import { useAdminAuth } from '../app/admin/AdminAuthContext'

const mockGoogle = jest.fn()
const mockSendLink = jest.fn()
const mockLogout = jest.fn()

jest.mock('../lib/firebase', () => ({ db: {}, auth: {}, storage: {} }))
jest.mock('../app/admin/AdminAuthContext', () => ({
  useAdminAuth: jest.fn(),
}))

function setupUnauthenticated() {
  ;(useAdminAuth as jest.Mock).mockReturnValue({
    status: 'signed_out',
    authed: false,
    signedInEmail: null,
    allowedPages: [],
    isSuperAdmin: false,
    currentUser: null,
    signInWithGoogle: mockGoogle,
    sendSignInLink: mockSendLink,
    logout: mockLogout,
  })
}

function setupAuthenticated(name = 'admin', isSuperAdmin = false, pages = ['/admin']) {
  ;(useAdminAuth as jest.Mock).mockReturnValue({
    status: 'authed',
    authed: true,
    signedInEmail: `${name}@example.com`,
    allowedPages: pages,
    isSuperAdmin,
    currentUser: { email: `${name}@example.com`, name, pages },
    signInWithGoogle: mockGoogle,
    sendSignInLink: mockSendLink,
    logout: mockLogout,
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  setupUnauthenticated()
})

describe('Navigation — Branding', () => {
  test('renders BlueOne logo image with correct alt text', () => {
    render(<Navigation />)
    expect(screen.getByAltText('BlueOne Logo')).toBeInTheDocument()
  })

  test('renders BlueOne Luxury Yacht tagline', () => {
    render(<Navigation />)
    expect(screen.getByText('BlueOne Luxury Yacht')).toBeInTheDocument()
  })

  test('logo is wrapped in a link to the home page', () => {
    render(<Navigation />)
    const homeLinks = screen.getAllByRole('link').filter(l => l.getAttribute('href') === '/')
    expect(homeLinks.length).toBeGreaterThan(0)
  })
})

describe('Navigation — Nav Links spelling and hrefs', () => {
  const expectedLinks = [
    { label: 'Experiences', href: '/experiences' },
    { label: 'The Yacht', href: '/blueone' },
    { label: 'Destinations', href: '/destinations' },
    { label: 'Rates', href: '/rates' },
    { label: 'About', href: '/about' },
    { label: 'Availability', href: '/availability' },
    { label: 'Reviews', href: '/reviews' },
    { label: 'Contact', href: '/contact' },
  ]

  expectedLinks.forEach(({ label, href }) => {
    test(`"${label}" link renders with href="${href}"`, () => {
      render(<Navigation />)
      // Links appear in both desktop and mobile markup
      const links = screen.getAllByRole('link', { name: label })
      expect(links.length).toBeGreaterThan(0)
      links.forEach(link => expect(link).toHaveAttribute('href', href))
    })
  })
})

describe('Navigation — Admin Login (unauthenticated)', () => {
  test('shows a Login button when not authenticated', () => {
    render(<Navigation />)
    expect(screen.getByText('Login')).toBeInTheDocument()
  })

  test('clicking Login reveals "Admin Login" label', () => {
    render(<Navigation />)
    fireEvent.click(screen.getByText('Login'))
    expect(screen.getByText('Admin Login')).toBeInTheDocument()
  })

  test('sign-in offers Google and an email link, with no password field', () => {
    render(<Navigation />)
    fireEvent.click(screen.getByText('Login'))
    expect(screen.getAllByText('Continue with Google').length).toBeGreaterThan(0)
    expect(screen.getAllByPlaceholderText('Email address').length).toBeGreaterThan(0)
    expect(screen.queryByPlaceholderText('Password')).not.toBeInTheDocument()
  })

  test('Continue with Google starts Google sign-in', async () => {
    mockGoogle.mockResolvedValue(undefined)
    render(<Navigation />)
    fireEvent.click(screen.getByText('Login'))
    fireEvent.click(screen.getAllByText('Continue with Google')[0])
    expect(mockGoogle).toHaveBeenCalledTimes(1)
  })

  test('sends a sign-in link and confirms where it went', async () => {
    mockSendLink.mockResolvedValue(undefined)
    render(<Navigation />)
    fireEvent.click(screen.getByText('Login'))
    fireEvent.change(screen.getAllByPlaceholderText('Email address')[0], {
      target: { value: 'agent@example.com' },
    })
    fireEvent.click(screen.getAllByText('Email me a sign-in link')[0])
    await screen.findAllByText('agent@example.com')
    expect(mockSendLink).toHaveBeenCalledWith('agent@example.com')
  })

  test('shows an error when the sign-in link cannot be sent', async () => {
    mockSendLink.mockRejectedValue(new Error('nope'))
    render(<Navigation />)
    fireEvent.click(screen.getByText('Login'))
    fireEvent.change(screen.getAllByPlaceholderText('Email address')[0], {
      target: { value: 'agent@example.com' },
    })
    fireEvent.click(screen.getAllByText('Email me a sign-in link')[0])
    await screen.findAllByText(/Could not send the sign-in link/)
  })

  test('explains when a signed-in account has no admin access', () => {
      ;(useAdminAuth as jest.Mock).mockReturnValue({
      status: 'no_access', authed: false, signedInEmail: 'stranger@example.com',
      allowedPages: [], isSuperAdmin: false, currentUser: null,
      signInWithGoogle: mockGoogle, sendSignInLink: mockSendLink, logout: mockLogout,
    })
    render(<Navigation />)
    fireEvent.click(screen.getByText('Login'))
    expect(screen.getAllByText(/stranger@example.com doesn.t have admin access/).length).toBeGreaterThan(0)
  })
})

describe('Navigation — Authenticated Admin', () => {
  test('shows the staff name instead of Login button when authenticated', () => {
    setupAuthenticated('captain')
    render(<Navigation />)
    expect(screen.queryByText('Login')).not.toBeInTheDocument()
    expect(screen.getByText('captain')).toBeInTheDocument()
  })

  test('shows "Dashboard" link for /admin page when admin dropdown is open', () => {
    setupAuthenticated('captain', false, ['/admin'])
    render(<Navigation />)
    // Open admin dropdown (click the username button)
    fireEvent.click(screen.getByText('captain'))
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument()
  })

  test('shows "Admin" label in dropdown for regular admin', () => {
    setupAuthenticated('captain', false, ['/admin'])
    render(<Navigation />)
    fireEvent.click(screen.getByText('captain'))
    expect(screen.getByText('Admin')).toBeInTheDocument()
  })

  test('shows "Super Admin" label in dropdown for super admin', () => {
    setupAuthenticated('superuser', true, ['/admin'])
    render(<Navigation />)
    fireEvent.click(screen.getByText('superuser'))
    expect(screen.getByText('Super Admin')).toBeInTheDocument()
  })

  test('shows Sign Out button in dropdown', () => {
    setupAuthenticated('captain')
    render(<Navigation />)
    fireEvent.click(screen.getByText('captain'))
    expect(screen.getByRole('button', { name: 'Sign Out' })).toBeInTheDocument()
  })

  test('calls logout when Sign Out is clicked', () => {
    setupAuthenticated('captain')
    render(<Navigation />)
    fireEvent.click(screen.getByText('captain'))
    fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }))
    expect(mockLogout).toHaveBeenCalledTimes(1)
  })
})

describe('Navigation — Mobile Menu', () => {
  test('initially renders Open menu toggle button', () => {
    render(<Navigation />)
    expect(screen.getByRole('button', { name: 'Open menu' })).toBeInTheDocument()
  })

  test('toggles to Close menu after click', () => {
    render(<Navigation />)
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(screen.getByRole('button', { name: 'Close menu' })).toBeInTheDocument()
  })

  test('mobile menu shows Admin Login section when not authenticated', () => {
    render(<Navigation />)
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(screen.getAllByText('Admin Login').length).toBeGreaterThan(0)
  })
})
