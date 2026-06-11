import './globals.css'

export const metadata = {
  title: 'My Order',
  description: 'My Order is an application that allows users to easily manage their orders while tracking their deliveries and returns.',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
