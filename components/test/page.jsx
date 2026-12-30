import { useEffect, useState } from "react";

export default function LeadSubmissions() {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/leadconnector-submissions")
      .then((res) => res.json())
      .then((data) => {
        setLeads(data?.submissions || []);
        setLoading(false);
      })
      .catch((err) => {
        setError("Failed to load submissions");
        setLoading(false);
      });
  }, []);

  if (loading) return <p>Loading submissions...</p>;
  if (error) return <p>{error}</p>;

  return (
    <div>
      <h2>Form Submissions</h2>

      <table border="1" cellPadding="10">
        <thead>
          <tr>
            <th>Name:</th>
            <th>Email</th>
            <th>Form ID</th>
            <th>Submitted At</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr key={lead.id}>
              <td>{lead?.contact?.name || "-"}</td>
              <td>{lead?.contact?.email || "-"}</td>
              <td>{lead.formId}</td>
              <td>
                {new Date(lead.createdAt).toLocaleDateString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
