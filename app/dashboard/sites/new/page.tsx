'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import Link from 'next/link';

export default function NewSitePage() {
  const { user } = useAuth();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [formData, setFormData] = useState({
    site_url: '',
    ga4_property_id: '',
    platform: 'nextjs',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const { supabase } = await import('@/lib/supabase');
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Please sign in again');
      const response = await fetch('/api/sites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
        body: JSON.stringify({
          ...formData,
          user_id: user?.id,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to create site');
      }

      router.push(`/dashboard/sites/${data.site.id}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center space-x-4">
        <Link href="/dashboard/sites">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
        </Link>
        <div>
          <h1 className="text-3xl font-semibold">Add New Site</h1>
          <p className="text-slate-600 mt-1">Connect your website to start tracking</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Site Details</CardTitle>
          <CardDescription>
            Enter your website information to generate an API key
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="platform">Website Platform</Label>
              <select id="platform" value={formData.platform} onChange={(e) => setFormData({ ...formData, platform: e.target.value })} className="w-full rounded-md border border-slate-300 bg-white p-2 text-slate-900">
                <option value="nextjs">Next.js / Custom Website</option>
                <option value="wordpress">WordPress</option><option value="webflow">Webflow (native forms)</option>
                <option value="other">Other (server-side API)</option>
              </select>
              <p className="text-sm text-slate-500">Custom websites use the server-side CRM API; WordPress can continue using the plugin.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="site_url">Site URL</Label>
              <Input
                id="site_url"
                type="url"
                placeholder="https://example.com"
                value={formData.site_url}
                onChange={(e) => setFormData({ ...formData, site_url: e.target.value })}
                required
              />
              <p className="text-sm text-slate-500">
                The full URL of your website
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ga4_property_id">GA4 Property ID (Optional)</Label>
              <Input
                id="ga4_property_id"
                placeholder="123456789"
                value={formData.ga4_property_id}
                onChange={(e) => setFormData({ ...formData, ga4_property_id: e.target.value })}
              />
              <p className="text-sm text-slate-500">
                Your Google Analytics 4 property ID for traffic tracking
              </p>
            </div>

            <div className="flex space-x-4 pt-4">
              <Link href="/dashboard/sites" className="flex-1">
                <Button type="button" variant="outline" className="w-full">
                  Cancel
                </Button>
              </Link>
              <Button type="submit" className="flex-1" disabled={loading}>
                {loading ? 'Creating...' : 'Create Site'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}