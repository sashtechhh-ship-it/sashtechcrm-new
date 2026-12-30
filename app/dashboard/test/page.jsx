'use client';

import {supabase} from '@/lib/supabase';
import { useEffect, useState } from "react";

export default function LeadSubmissions() {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

useEffect(() => {
  supabase.auth.getSession().then(({data:{session}})=>fetch("/api/leadconnector/leads",{headers:{Authorization:'Bearer '+session?.access_token}}))
    .then(async res => {const data=await res.json();if(!res.ok)throw new Error(data.error);return data;})
    .then(data => setLeads(Array.isArray(data)?data:data.submissions || []))
    .catch(() => setError("Failed to load leads"))
    .finally(() => setLoading(false));
}, []);


  if (loading) return <p>Loading submissions...</p>;
  if (error) return <p>{error}</p>;

  return (
    <div>
      <h2>Form Submissions</h2>

      <table border="1" cellPadding="10">
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
            <th>Form ID</th>
            <th>Submitted At</th>
            <th>Message:</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr key={lead.id}>
              <td>{lead?.contact?.name || "-"}</td>
              <td>{lead?.contact?.email || "-"}</td>
              <td>{lead.formId}</td>
              <td>{new Date(lead.createdAt).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
