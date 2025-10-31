import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import AuthListener from './AuthListener'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'Tyre Rewards Admin',
  description: 'Admin panel for managing tyre rewards users and points',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <div className="min-h-screen bg-gray-50">
          <AuthListener />
          <nav className="bg-primary-600 shadow-lg">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="flex justify-between h-16">
                <div className="flex items-center">
                  <h1 className="text-xl font-bold text-white">
                    Tyre Rewards Admin
                  </h1>
                </div>
                <div className="flex items-center space-x-4">
                  <span className="text-white text-sm">
                    Welcome, Admin
                  </span>
                </div>
              </div>
            </div>
          </nav>
          <main>{children}</main>
        </div>
      </body>
    </html>
  )
}