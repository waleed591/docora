// Define a class for a simple calculator
class SimpleCalculator:
    # Method to add two numbers
    def add(self, num1, num2):
        return num1 + num2

    # Method to subtract two numbers
    def subtract(self, num1, num2):
        return num1 - num2

    # Method to multiply two numbers
    def multiply(self, num1, num2):
        return num1 * num2

    # Method to divide two numbers
    def divide(self, num1, num2):
        if num2 != 0:
            return num1 / num2
        else:
            return "Error: Division by zero"

# Main function to run the calculator
def main():
    calculator = SimpleCalculator()
    print("Enter 'exit' to quit.")
    
    while True:
        # Get user input
        operation = input("Enter an operation (+, -, *, /): ")
        if operation == 'exit':
            break
        
        num1 = float(input("Enter the first number: "))
        num2 = float(input(f"Enter the second number for {operation}: "))

        try:
            # Perform the operation
            result = None
            if operation == '+':
                result = calculator.add(num1, num2)
            elif operation == '-':
                result = calculator.subtract(num1, num2)
            elif operation == '*':
                result = calculator.multiply(num1, num2)
            elif operation == '/':
                result = calculator.divide(num1, num2)

            # Print the result
            if result is not None:
                print(f"The result of {num1} {operation} {num2} is: {result}")
        except ValueError:
            print("Invalid input. Please enter valid numbers.")

if __name__ == "__main__":
    main()