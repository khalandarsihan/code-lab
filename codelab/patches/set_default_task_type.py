"""Give every task that has no type the type "code" (the field is new; everything before it was a code task).

Frappe's new column already defaults to "code", so this normally changes nothing. It is here so an odd database
(a restored backup, a column added by hand) cannot leave a task without a type. Safe to run again.
"""

import frappe


def execute():
	frappe.db.sql("update `tabLab Task` set task_type = 'code' where task_type is null or task_type = ''")
