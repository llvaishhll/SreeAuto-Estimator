import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select';
import { Trash2, Plus, FileText, LogOut, FolderOpen } from 'lucide-react';
import { jsPDF } from 'jspdf';
import axios from 'axios';

const Dashboard = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  // Header fields
  const [customerName, setCustomerName] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [jobCardNumber, setJobCardNumber] = useState('');

  // Line items
  const [lineItems, setLineItems] = useState([{
    id: Date.now(),
    item_type: 'Labor',
    description: '',
    cost_or_hours: 0,
    unit_price: 0,
    quantity: 1,
    line_total: 0
  }]);

  // Calculate unit price based on business rules
  const calculateUnitPrice = (itemType, costOrHours, quantity) => {
    let unitPrice = 0;

    switch (itemType) {
      case 'Diagnostic/Software':
        unitPrice = costOrHours * 300;
        break;

      case 'Labor':
        const totalHours = costOrHours * quantity;
        if (totalHours <= 5.0) {
          unitPrice = costOrHours * 200;
        } else if (totalHours <= 10.0) {
          unitPrice = costOrHours * 180;
        } else {
          unitPrice = costOrHours * 150;
        }
        break;

      case 'Standard Part':
        if (costOrHours <= 50) {
          unitPrice = costOrHours * 3.0;
        } else if (costOrHours <= 200) {
          unitPrice = costOrHours * 2.2;
        } else if (costOrHours <= 500) {
          unitPrice = costOrHours * 1.8;
        } else if (costOrHours <= 1500) {
          unitPrice = costOrHours * 1.5;
        } else if (costOrHours <= 4000) {
          unitPrice = costOrHours * 1.35;
        } else {
          unitPrice = costOrHours * 1.25;
        }
        break;

      case 'High-Visibility Part':
        unitPrice = costOrHours / 0.88;
        break;

      default:
        unitPrice = 0;
    }

    return parseFloat(unitPrice.toFixed(2));
  };

  // Update line item calculations
  const updateLineItem = (id, field, value) => {
    setLineItems(items => items.map(item => {
      if (item.id === id) {
        const updated = { ...item, [field]: value };

        // Recalculate unit price and line total
        const unitPrice = calculateUnitPrice(updated.item_type, parseFloat(updated.cost_or_hours) || 0, parseFloat(updated.quantity) || 1);
        updated.unit_price = unitPrice;
        updated.line_total = unitPrice * (parseFloat(updated.quantity) || 0);

        return updated;
      }
      return item;
    }));
  };

  const addLineItem = () => {
    setLineItems([...lineItems, {
      id: Date.now(),
      item_type: 'Labor',
      description: '',
      cost_or_hours: 0,
      unit_price: 0,
      quantity: 1,
      line_total: 0
    }]);
  };

  const deleteLineItem = (id) => {
    if (lineItems.length > 1) {
      setLineItems(lineItems.filter(item => item.id !== id));
    }
  };

  // Calculate totals
  const calculateTotals = () => {
    let totalLabor = 0;
    let totalParts = 0;
    let totalCost = 0;

    lineItems.forEach(item => {
      const lineTotal = item.line_total || 0;
      if (item.item_type === 'Labor' || item.item_type === 'Diagnostic/Software') {
        totalLabor += lineTotal;
      } else {
        totalParts += lineTotal;
      }

      // Calculate cost for GP
      if (item.item_type === 'Labor' || item.item_type === 'Diagnostic/Software') {
        // For labor, cost is hours * rough internal cost (let's assume 100 AED/hr)
        totalCost += (item.cost_or_hours || 0) * (item.quantity || 0) * 100;
      } else {
        // For parts, cost is the input cost
        totalCost += (item.cost_or_hours || 0) * (item.quantity || 0);
      }
    });

    const subtotal = totalLabor + totalParts;
    const vat = subtotal * 0.05;
    const grandTotal = subtotal + vat;
    const gpPercentage = subtotal > 0 ? ((subtotal - totalCost) / subtotal * 100) : 0;

    return {
      total_labor: parseFloat(totalLabor.toFixed(2)),
      total_parts: parseFloat(totalParts.toFixed(2)),
      subtotal: parseFloat(subtotal.toFixed(2)),
      vat: parseFloat(vat.toFixed(2)),
      grand_total: parseFloat(grandTotal.toFixed(2)),
      gp_percentage: parseFloat(gpPercentage.toFixed(2))
    };
  };

  const totals = calculateTotals();

  // Save quotation
  const saveQuotation = async () => {
    if (!customerName || !vehicleModel || !jobCardNumber) {
      alert('Please fill in customer details');
      return;
    }

    try {
      await axios.post(
        `${process.env.REACT_APP_BACKEND_URL}/api/quotations`,
        {
          customer_name: customerName,
          vehicle_model: vehicleModel,
          job_card_number: jobCardNumber,
          line_items: lineItems.map(({ id, ...item }) => item),
          totals: totals
        },
        { withCredentials: true }
      );
      alert('Quotation saved successfully!');
    } catch (error) {
      alert('Failed to save quotation: ' + (error.response?.data?.detail || error.message));
    }
  };

  // Export to PDF
  const exportToPDF = () => {
    const doc = new jsPDF();

    // Header
    doc.setFontSize(20);
    doc.setFont('helvetica', 'bold');
    doc.text('SERVICE QUOTATION', 105, 20, { align: 'center' });

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text('Precision Auto Estimator - BMW & MINI Specialists', 105, 28, { align: 'center' });

    // Customer Details
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('Customer Information', 14, 45);

    doc.setFont('helvetica', 'normal');
    doc.text(`Customer Name: ${customerName}`, 14, 52);
    doc.text(`Vehicle: ${vehicleModel}`, 14, 58);
    doc.text(`Job Card #: ${jobCardNumber}`, 14, 64);
    doc.text(`Date: ${new Date().toLocaleDateString()}`, 14, 70);

    // Line Items Table
    const startY = 82;
    doc.setFont('helvetica', 'bold');
    doc.text('Description', 14, startY);
    doc.text('Type', 120, startY);
    doc.text('Qty', 155, startY);
    doc.text('Price (AED)', 170, startY);
    doc.text('Total (AED)', 190, startY, { align: 'right' });

    doc.setDrawColor(0, 0, 0);
    doc.line(14, startY + 2, 196, startY + 2);

    let yPos = startY + 8;
    doc.setFont('helvetica', 'normal');

    lineItems.forEach(item => {
      if (yPos > 270) {
        doc.addPage();
        yPos = 20;
      }

      const desc = item.description.substring(0, 40);
      doc.text(desc, 14, yPos);
      doc.text(item.item_type.substring(0, 15), 120, yPos);
      doc.text(item.quantity.toString(), 155, yPos);
      doc.text(item.unit_price.toFixed(2), 170, yPos);
      doc.text(item.line_total.toFixed(2), 190, yPos, { align: 'right' });
      yPos += 7;
    });

    // Totals
    yPos += 5;
    doc.line(14, yPos, 196, yPos);
    yPos += 8;

    doc.text('Subtotal:', 140, yPos);
    doc.text(`${totals.subtotal.toFixed(2)} AED`, 190, yPos, { align: 'right' });
    yPos += 7;

    doc.text('VAT (5%):', 140, yPos);
    doc.text(`${totals.vat.toFixed(2)} AED`, 190, yPos, { align: 'right' });
    yPos += 7;

    doc.setFont('helvetica', 'bold');
    doc.text('Grand Total:', 140, yPos);
    doc.text(`${totals.grand_total.toFixed(2)} AED`, 190, yPos, { align: 'right' });

    // Footer
    doc.setFontSize(9);
    doc.setFont('helvetica', 'italic');
    doc.text('Thank you for choosing our service', 105, 285, { align: 'center' });

    doc.save(`quotation_${jobCardNumber || 'draft'}_${Date.now()}.pdf`);
  };

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: 'Inter, sans-serif' }}>
      {/* Top Bar */}
      <div className="sticky top-0 z-50 bg-white border-b border-neutral-200">
        <div className="w-full max-w-[1400px] mx-auto px-4 md:px-8 py-4 flex items-center justify-between">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950" style={{ fontFamily: 'Outfit, sans-serif' }} data-testid="dashboard-title">
            Precision Auto Estimator
          </h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-neutral-600">Welcome, {user?.name}</span>
            <Button
              onClick={() => navigate('/quotations')}
              variant="outline"
              className="rounded-sm border-neutral-900 text-neutral-900 hover:bg-neutral-100"
              data-testid="view-quotations-button"
            >
              <FolderOpen className="w-4 h-4 mr-2" />
              Saved Quotations
            </Button>
            <Button
              onClick={logout}
              variant="outline"
              className="rounded-sm border-neutral-900 text-neutral-900 hover:bg-neutral-100"
              data-testid="logout-button"
            >
              <LogOut className="w-4 h-4 mr-2" />
              Logout
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="w-full max-w-[1400px] mx-auto p-4 md:p-8">
        {/* Customer Details Section */}
        <div className="bg-neutral-50 border border-neutral-200 p-6 mb-6 rounded-sm" data-testid="customer-details-section">
          <h2 className="text-xl font-semibold tracking-tight text-neutral-900 mb-4" style={{ fontFamily: 'Outfit, sans-serif' }}>
            Customer & Vehicle Details
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <Label className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Customer Name</Label>
              <Input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="mt-2 rounded-sm"
                placeholder="Enter customer name"
                data-testid="customer-name-input"
              />
            </div>
            <div>
              <Label className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Vehicle Model/Year</Label>
              <Input
                value={vehicleModel}
                onChange={(e) => setVehicleModel(e.target.value)}
                className="mt-2 rounded-sm"
                placeholder="e.g., BMW 320i 2020"
                data-testid="vehicle-model-input"
              />
            </div>
            <div>
              <Label className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Job Card Number</Label>
              <Input
                value={jobCardNumber}
                onChange={(e) => setJobCardNumber(e.target.value)}
                className="mt-2 rounded-sm"
                placeholder="e.g., JC-2024-001"
                data-testid="job-card-input"
              />
            </div>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="border border-neutral-200 rounded-sm overflow-hidden mb-6" data-testid="line-items-table">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-neutral-100 border-b border-neutral-200">
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Type</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Description</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Cost/Hours</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Unit Price</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Qty</th>
                  <th className="p-2 text-left text-xs font-semibold uppercase tracking-wider text-neutral-700">Line Total</th>
                  <th className="p-2 text-center text-xs font-semibold uppercase tracking-wider text-neutral-700">Action</th>
                </tr>
              </thead>
              <tbody>
                {lineItems.map((item, index) => (
                  <tr key={item.id} className="border-b border-neutral-200 hover:bg-neutral-50 transition-colors duration-200" data-testid={`line-item-${index}`}>
                    <td className="p-2" style={{ minWidth: '180px' }}>
                      <Select
                        value={item.item_type}
                        onValueChange={(value) => updateLineItem(item.id, 'item_type', value)}
                      >
                        <SelectTrigger className="rounded-sm" data-testid={`item-type-select-${index}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Labor">Labor</SelectItem>
                          <SelectItem value="Standard Part">Standard Part</SelectItem>
                          <SelectItem value="High-Visibility Part">High-Visibility Part</SelectItem>
                          <SelectItem value="Diagnostic/Software">Diagnostic/Software</SelectItem>
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="p-2">
                      <Input
                        value={item.description}
                        onChange={(e) => updateLineItem(item.id, 'description', e.target.value)}
                        className="rounded-sm"
                        placeholder="Description"
                        data-testid={`description-input-${index}`}
                      />
                    </td>
                    <td className="p-2">
                      <Input
                        type="number"
                        step="0.01"
                        value={item.cost_or_hours}
                        onChange={(e) => updateLineItem(item.id, 'cost_or_hours', e.target.value)}
                        className="rounded-sm"
                        data-testid={`cost-hours-input-${index}`}
                      />
                    </td>
                    <td className="p-2">
                      <div className="px-3 py-2 bg-neutral-100 rounded-sm text-sm font-medium text-neutral-900" data-testid={`unit-price-${index}`}>
                        {item.unit_price.toFixed(2)} AED
                      </div>
                    </td>
                    <td className="p-2" style={{ width: '100px' }}>
                      <Input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={item.quantity}
                        onChange={(e) => updateLineItem(item.id, 'quantity', e.target.value)}
                        className="rounded-sm"
                        data-testid={`quantity-input-${index}`}
                      />
                    </td>
                    <td className="p-2">
                      <div className="px-3 py-2 bg-neutral-900 rounded-sm text-sm font-bold text-white" data-testid={`line-total-${index}`}>
                        {item.line_total.toFixed(2)} AED
                      </div>
                    </td>
                    <td className="p-2 text-center">
                      <Button
                        onClick={() => deleteLineItem(item.id)}
                        variant="ghost"
                        size="sm"
                        className="hover:bg-red-50 hover:text-red-600 transition-colors duration-200"
                        disabled={lineItems.length === 1}
                        data-testid={`delete-line-item-${index}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="p-4 bg-neutral-50 border-t border-neutral-200">
            <Button
              onClick={addLineItem}
              className="bg-neutral-950 text-white hover:bg-neutral-800 rounded-sm transition-colors duration-200"
              data-testid="add-line-item-button"
            >
              <Plus className="w-4 h-4 mr-2" />
              Add Line Item
            </Button>
          </div>
        </div>

        {/* Summary and Actions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Actions */}
          <div className="flex flex-col gap-4">
            <Button
              onClick={saveQuotation}
              className="bg-green-700 text-white hover:bg-green-800 rounded-sm h-12 text-base font-semibold transition-colors duration-200"
              data-testid="save-quotation-button"
            >
              Save Quotation
            </Button>
            <Button
              onClick={exportToPDF}
              variant="outline"
              className="border-2 border-neutral-900 text-neutral-900 hover:bg-neutral-100 rounded-sm h-12 text-base font-semibold transition-colors duration-200"
              data-testid="export-pdf-button"
            >
              <FileText className="w-5 h-5 mr-2" />
              Export to PDF
            </Button>
          </div>

          {/* Summary */}
          <div className="bg-neutral-50 border border-neutral-200 p-6 rounded-sm" data-testid="summary-section">
            <h3 className="text-lg font-semibold text-neutral-900 mb-4" style={{ fontFamily: 'Outfit, sans-serif' }}>
              Summary
            </h3>
            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-neutral-600">Total Labor:</span>
                <span className="font-semibold text-neutral-900" data-testid="total-labor">{totals.total_labor.toFixed(2)} AED</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-neutral-600">Total Parts:</span>
                <span className="font-semibold text-neutral-900" data-testid="total-parts">{totals.total_parts.toFixed(2)} AED</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-neutral-600">Subtotal:</span>
                <span className="font-semibold text-neutral-900" data-testid="subtotal">{totals.subtotal.toFixed(2)} AED</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-neutral-600">VAT (5%):</span>
                <span className="font-semibold text-neutral-900" data-testid="vat">{totals.vat.toFixed(2)} AED</span>
              </div>
              <div className="pt-3 border-t border-neutral-300 flex justify-between">
                <span className="font-bold text-lg text-neutral-950">Grand Total:</span>
                <span className="font-bold text-xl text-neutral-950" data-testid="grand-total">{totals.grand_total.toFixed(2)} AED</span>
              </div>
              <div className="pt-3 border-t border-neutral-300 flex justify-between">
                <span className="font-bold text-sm text-neutral-700">Expected GP Margin:</span>
                <span className="font-bold text-2xl" style={{ color: '#0056B3' }} data-testid="gp-percentage">{totals.gp_percentage.toFixed(2)}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
